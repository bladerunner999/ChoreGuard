// BackgroundShieldHandler.swift
// Handles silent push notifications to shield/unshield apps in the background
// Add this file to the ChoreGuard target in Xcode

import Foundation
import UIKit
import ManagedSettings
import FamilyControls

@objc class BackgroundShieldHandler: NSObject {
    
    static let shared = BackgroundShieldHandler()
    private let store = ManagedSettingsStore()
    
    /// Called from AppDelegate when a silent push arrives
    @objc func handleBackgroundPush(_ userInfo: [AnyHashable: Any], completion: @escaping (UIBackgroundFetchResult) -> Void) {
        
        guard let action = userInfo["action"] as? String else {
            completion(.noData)
            return
        }
        
        if #available(iOS 16.0, *) {
            switch action {
            case "shield":
                // Lock apps using saved selection
                guard let selection = SharedStore.shared.loadSelection() else {
                    completion(.noData)
                    return
                }
                
                let childName = userInfo["childName"] as? String ?? "Champ"
                SharedStore.shared.childName = childName
                SharedStore.shared.isShielded = true
                
                store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
                store.shield.applicationCategories = selection.categoryTokens.isEmpty
                    ? nil
                    : ShieldSettings.ActivityCategoryPolicy.specific(selection.categoryTokens)
                store.shield.webDomains = selection.webDomainTokens.isEmpty ? nil : selection.webDomainTokens
                
                completion(.newData)
                
            case "unshield":
                // Unlock apps
                SharedStore.shared.isShielded = false
                
                store.shield.applications = nil
                store.shield.applicationCategories = nil
                store.shield.webDomains = nil
                
                completion(.newData)
                
            default:
                completion(.noData)
            }
        } else {
            completion(.noData)
        }
    }
}
