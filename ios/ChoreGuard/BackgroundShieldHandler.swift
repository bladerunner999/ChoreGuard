import FamilyControls
import ManagedSettings
import UIKit

/// Handles silent APNs pushes with `action: "shield"` or `action: "unshield"`.
/// Called from AppDelegate before the payload reaches Expo/expo-notifications.
@available(iOS 16.0, *)
class BackgroundShieldHandler {
    static let shared = BackgroundShieldHandler()

    private let store = ManagedSettingsStore(named: .init("group.com.choreguard.app"))
    private let defaults = UserDefaults(suiteName: "group.com.choreguard.app")!

    func handleBackgroundPush(
        _ userInfo: [AnyHashable: Any],
        completion: @escaping (UIBackgroundFetchResult) -> Void
    ) {
        guard let action = userInfo["action"] as? String else {
            completion(.noData)
            return
        }

        switch action {
        case "unshield":
            store.clearAllSettings()
            // Also clear the default (unnamed) store — see note in ScreenLockModule.
            ManagedSettingsStore().clearAllSettings()
            completion(.newData)

        case "shield":
            applyShield()
            completion(.newData)

        default:
            completion(.noData)
        }
    }

    // MARK: - Private

    private func applyShield() {
        guard
            let data = defaults.data(forKey: "selectedApps"),
            let selection = try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data)
        else { return }

        store.shield.applications = selection.applicationTokens
        store.shield.webDomains = selection.webDomainTokens
        store.shield.applicationCategories = ShieldSettings.ActivityCategoryPolicy.specific(
            selection.categoryTokens
        )
    }
}
