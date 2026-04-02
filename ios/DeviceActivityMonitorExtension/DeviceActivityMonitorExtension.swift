// DeviceActivityMonitorExtension.swift
// Runs in background to enforce bedtime app shielding

import DeviceActivity
import ManagedSettings
import FamilyControls
import Foundation

class DeviceActivityMonitorExtension: DeviceActivityMonitor {
    
    let store = ManagedSettingsStore()
    
    // Called when the scheduled activity interval STARTS (bedtime begins)
    override func intervalDidStart(for activity: DeviceActivityName) {
        super.intervalDidStart(for: activity)
        
        if activity == DeviceActivityName("bedtime") {
            // It's bedtime — shield all selected apps
            guard let selection = SharedStore.shared.loadSelection() else { return }
            
            SharedStore.shared.isShielded = true
            
            store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
            store.shield.applicationCategories = selection.categoryTokens.isEmpty
                ? nil
                : ShieldSettings.ActivityCategoryPolicy.specific(selection.categoryTokens)
            store.shield.webDomains = selection.webDomainTokens.isEmpty ? nil : selection.webDomainTokens
        }
    }
    
    // Called when the scheduled activity interval ENDS (morning/wake time)
    override func intervalDidEnd(for activity: DeviceActivityName) {
        super.intervalDidEnd(for: activity)
        
        if activity == DeviceActivityName("bedtime") {
            // Morning — re-shield apps (they should be locked until tasks are done)
            // Apps stay locked; the main app will unshield when tasks are approved
            guard let selection = SharedStore.shared.loadSelection() else { return }
            
            SharedStore.shared.isShielded = true
            
            store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
            store.shield.applicationCategories = selection.categoryTokens.isEmpty
                ? nil
                : ShieldSettings.ActivityCategoryPolicy.specific(selection.categoryTokens)
            store.shield.webDomains = selection.webDomainTokens.isEmpty ? nil : selection.webDomainTokens
        }
    }
}

