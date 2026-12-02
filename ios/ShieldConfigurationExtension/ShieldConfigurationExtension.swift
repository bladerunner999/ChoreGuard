import ManagedSettings
import ManagedSettingsUI
import UIKit

// Override the functions below to customize the shield configuration used in various situations.
// Make sure that your class name matches the NSExtensionPrincipalClass in your Info.plist.
class ShieldConfigurationExtension: ShieldConfigurationDataSource {

    private let defaults = UserDefaults(suiteName: "group.com.choreguard.app")

    override func configuration(shielding application: Application) -> ShieldConfiguration {
        let childName = defaults?.string(forKey: "childName") ?? "there"
        return makeShield(childName: childName)
    }

    override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration {
        let childName = defaults?.string(forKey: "childName") ?? "there"
        return makeShield(childName: childName)
    }

    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
        let childName = defaults?.string(forKey: "childName") ?? "there"
        return makeShield(childName: childName)
    }

    override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration {
        let childName = defaults?.string(forKey: "childName") ?? "there"
        return makeShield(childName: childName)
    }

    // MARK: - Private

    private func makeShield(childName: String) -> ShieldConfiguration {
        return ShieldConfiguration(
            backgroundBlurStyle: .systemUltraThinMaterialDark,
            backgroundColor: UIColor(red: 0.10, green: 0.12, blue: 0.20, alpha: 0.95),
            icon: UIImage(named: "AppIcon"),
            title: ShieldConfiguration.Label(
                text: "Apps are Locked 🔒",
                color: UIColor.white
            ),
            subtitle: ShieldConfiguration.Label(
                text: "Hey \(childName)! Complete your chores in ChoreGuard to unlock this app.",
                color: UIColor.white.withAlphaComponent(0.7)
            ),
            primaryButtonLabel: ShieldConfiguration.Label(
                text: "Go to ChoreGuard",
                color: UIColor.white
            ),
            primaryButtonBackgroundColor: UIColor(red: 0.23, green: 0.51, blue: 0.96, alpha: 1.0)
        )
    }
}
