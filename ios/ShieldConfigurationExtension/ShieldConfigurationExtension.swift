// ShieldConfigurationExtension.swift
// Customizes the lock screen shown when a kid opens a blocked app

import ManagedSettings
import ManagedSettingsUI
import UIKit

class ShieldConfigurationExtension: ShieldConfigurationDataSource {
    
    override func configuration(shielding application: Application) -> ShieldConfiguration {
        return createConfig()
    }
    
    override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration {
        return createConfig()
    }
    
    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
        return createConfig()
    }
    
    override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration {
        return createConfig()
    }
    
    private func createConfig() -> ShieldConfiguration {
        let childName = SharedStore.shared.childName
        
        return ShieldConfiguration(
            backgroundBlurStyle: .systemThickMaterialDark,
            backgroundColor: UIColor(red: 0.067, green: 0.067, blue: 0.067, alpha: 1.0),
            icon: UIImage(systemName: "shield.checkered"),
            title: ShieldConfiguration.Label(
                text: "🛡️ App Locked",
                color: UIColor(red: 0.23, green: 0.51, blue: 0.96, alpha: 1.0)
            ),
            subtitle: ShieldConfiguration.Label(
                text: "Hey \(childName)! Complete your chores to unlock this app.",
                color: UIColor.white.withAlphaComponent(0.7)
            ),
            primaryButtonLabel: ShieldConfiguration.Label(
                text: "Open ChoreGuard",
                color: UIColor.white
            ),
            primaryButtonBackgroundColor: UIColor(red: 0.23, green: 0.51, blue: 0.96, alpha: 1.0),
            secondaryButtonLabel: ShieldConfiguration.Label(
                text: "OK",
                color: UIColor.white.withAlphaComponent(0.5)
            )
        )
    }
}

