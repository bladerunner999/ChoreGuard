import { NativeModules, AppState, AppStateStatus } from 'react-native';
import { shieldStateManager } from './ShieldStateManager';

const { ScreenLockModule } = NativeModules;

export type AuthorizationStatus = 'approved' | 'denied' | 'notDetermined' | 'unknown';

class FamilyControlsManager {
  private lastKnownStatus: AuthorizationStatus | null = null;
  private appStateSubscription: any = null;

  startMonitoring(): void {
    this.checkAuthorizationOnForeground();
    this.appStateSubscription = AppState.addEventListener('change', this.handleAppStateChange);
  }

  stopMonitoring(): void {
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
  }

  private handleAppStateChange = async (nextState: AppStateStatus): Promise<void> => {
    if (nextState === 'active') {
      await this.checkAuthorizationOnForeground();
    }
  };

  async checkAuthorizationOnForeground(): Promise<void> {
    if (!ScreenLockModule) return;
    try {
      const currentStatus: AuthorizationStatus = await ScreenLockModule.checkAuthStatus();
      const wasRevoked = this.lastKnownStatus === 'approved' && currentStatus !== 'approved';
      this.lastKnownStatus = currentStatus;
      if (wasRevoked) {
        await this.handleRevocation();
      }
    } catch (err) {
      console.warn('[FamilyControlsManager] checkAuthStatus failed:', err);
    }
  }

  private async handleRevocation(): Promise<void> {
    try {
      const auth = require('@react-native-firebase/auth').default;
      const firestore = require('@react-native-firebase/firestore').default;
      const user = auth().currentUser;
      if (!user) return;

      const userSnap = await firestore().collection('users').doc(user.uid).get();
      const userData = userSnap.data();
      if (!userData) return;

      await firestore().collection('adminLogs').add({
        eventType: 'screen_time_authorization_revoked',
        familyId: userData.familyId,
        childId: user.uid,
        details: { detectedAt: new Date().toISOString() },
        severity: 'warning',
        createdAt: firestore.FieldValue.serverTimestamp(),
        reviewed: false,
      });

      await firestore().collection('members').doc(user.uid).update({
        currentShieldState: 'error',
        shieldStateUpdatedAt: firestore.FieldValue.serverTimestamp(),
      });

      await shieldStateManager.transitionTo('error', 'authorization_revoked');
    } catch (err) {
      console.warn('[FamilyControlsManager] handleRevocation failed:', err);
    }
  }

  async requestAuthorization(): Promise<AuthorizationStatus> {
    if (!ScreenLockModule) return 'unknown';
    try {
      const status: AuthorizationStatus = await ScreenLockModule.requestAuthorization();
      this.lastKnownStatus = status;
      return status;
    } catch {
      return 'denied';
    }
  }

  getCurrentStatus(): AuthorizationStatus | null {
    return this.lastKnownStatus;
  }
}

export const familyControlsManager = new FamilyControlsManager();
