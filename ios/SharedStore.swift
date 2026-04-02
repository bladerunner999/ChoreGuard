// SharedStore.swift
// Shared between main app and all extensions via App Group
// TARGET MEMBERSHIP: Check ALL targets (ChoreGuard, DeviceActivityMonitor, ShieldConfiguration, ShieldAction)

import Foundation
import FamilyControls
import ManagedSettings

let appGroupID = "group.com.choreguard.app"

class SharedStore {
    static let shared = SharedStore()
    
    private let defaults: UserDefaults?
    
    private init() {
        defaults = UserDefaults(suiteName: appGroupID)
    }
    
    // MARK: - App Selection Storage
    
    /// Save the selected apps to shield
    func saveSelection(_ selection: FamilyActivitySelection) {
        let encoder = JSONEncoder()
        if let data = try? encoder.encode(selection) {
            defaults?.set(data, forKey: "selectedApps")
        }
    }
    
    /// Load the selected apps
    func loadSelection() -> FamilyActivitySelection? {
        guard let data = defaults?.data(forKey: "selectedApps") else { return nil }
        let decoder = JSONDecoder()
        return try? decoder.decode(FamilyActivitySelection.self, from: data)
    }
    
    // MARK: - Shield State
    
    /// Whether apps should currently be shielded (locked)
    var isShielded: Bool {
        get { defaults?.bool(forKey: "isShielded") ?? true }
        set { defaults?.set(newValue, forKey: "isShielded") }
    }
    
    // MARK: - Child Info
    
    /// Store the active child's name for shield screen display
    var childName: String {
        get { defaults?.string(forKey: "childName") ?? "Champ" }
        set { defaults?.set(newValue, forKey: "childName") }
    }
    
    // MARK: - Bedtime
    
    /// Store bedtime as "HH:mm" string
    var bedtime: String? {
        get { defaults?.string(forKey: "bedtime") }
        set { defaults?.set(newValue, forKey: "bedtime") }
    }
    
    /// Parse bedtime into hour and minute
    func bedtimeComponents() -> (hour: Int, minute: Int)? {
        guard let bt = bedtime else { return nil }
        let parts = bt.split(separator: ":").compactMap { Int($0) }
        guard parts.count == 2 else { return nil }
        return (hour: parts[0], minute: parts[1])
    }
}
