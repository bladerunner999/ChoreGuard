import { NativeModules } from 'react-native';

const { ScreenLockModule } = NativeModules;

export type ShieldState = 'locked' | 'unlocked' | 'pending_review' | 'error';

interface PersistedShieldState {
  state: ShieldState;
  childId: string;
  familyId: string;
}

interface TransitionResult {
  success: boolean;
  previousState: ShieldState | null;
  newState: ShieldState;
  error?: string;
}

class ShieldStateManager {
  private currentState: ShieldState = 'locked';
  private childId: string = '';
  private familyId: string = '';
  private childDisplayName: string = 'Champ';
  private initialized = false;
  private firestoreListener: (() => void) | null = null;

  async initialize(childId: string, familyId: string, childDisplayName?: string): Promise<void> {
    this.childId = childId;
    this.familyId = familyId;
    this.childDisplayName = childDisplayName ?? 'Champ';

    try {
      const persisted = await this.readFromNative();
      if (persisted && persisted.childId === childId) {
        this.currentState = persisted.state;
      } else {
        const firestore = require('@react-native-firebase/firestore').default;
        const snap = await firestore().collection('members').doc(childId).get();
        const serverState = snap.data()?.currentShieldState as ShieldState | undefined;
        this.currentState = serverState ?? 'locked';
        await this.writeToNative(this.currentState);
      }
      this.initialized = true;
      this.startFirestoreListener(childId);
    } catch (err) {
      this.currentState = 'error';
      this.initialized = true;
      await this.writeToNative('locked').catch(() => {});
      throw err;
    }
  }

  getState(): ShieldState { return this.currentState; }
  isInitialized(): boolean { return this.initialized; }

  async transitionTo(newState: ShieldState, triggeredBy: string): Promise<TransitionResult> {
    const previousState = this.currentState;
    if (!this.initialized) {
      return { success: false, previousState: null, newState, error: 'Not initialized' };
    }
    try {
      await this.writeToNative(newState);
      this.currentState = newState;
      await this.applyNativeShield(newState);
      return { success: true, previousState, newState };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      return { success: false, previousState, newState, error };
    }
  }

  private startFirestoreListener(childId: string): void {
    this.firestoreListener?.();
    const firestore = require('@react-native-firebase/firestore').default;
    this.firestoreListener = firestore()
      .collection('members')
      .doc(childId)
      .onSnapshot(async (snap: any) => {
        if (!snap.exists) return;
        const serverState = snap.data()?.currentShieldState as ShieldState | undefined;
        if (!serverState || serverState === this.currentState) return;
        await this.transitionTo(serverState, 'server_update');
      });
  }

  private async applyNativeShield(state: ShieldState): Promise<void> {
    if (!ScreenLockModule) return;
    if (state === 'unlocked') {
      await ScreenLockModule.unshieldApps();
    } else {
      await ScreenLockModule.shieldApps(this.childDisplayName);
    }
  }

  private async writeToNative(state: ShieldState): Promise<void> {
    if (!ScreenLockModule?.writeShieldState) return;
    await ScreenLockModule.writeShieldState(state, this.childId, this.familyId);
  }

  private async readFromNative(): Promise<PersistedShieldState | null> {
    if (!ScreenLockModule?.readShieldState) return null;
    try {
      const result = await ScreenLockModule.readShieldState();
      if (!result?.childId) return null;
      return { state: result.state as ShieldState, childId: result.childId, familyId: result.familyId };
    } catch { return null; }
  }

  destroy(): void {
    this.firestoreListener?.();
    this.firestoreListener = null;
    this.currentState = 'locked';
    this.childId = '';
    this.familyId = '';
    this.initialized = false;
  }
}

export const shieldStateManager = new ShieldStateManager();
