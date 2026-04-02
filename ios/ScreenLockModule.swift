
// ScreenLockModule.swift 
// React Native Native Module for Screen Time API

import Foundation
import FamilyControls
import ManagedSettings
import DeviceActivity
import SwiftUI
import UIKit
import BackgroundTasks
@objc(ScreenLockModule)
class ScreenLockModule: NSObject {
    
    private let store = ManagedSettingsStore()
    private let center = DeviceActivityCenter()
    
    @objc static func requiresMainQueueSetup() -> Bool {
        return true
    }
    
    // MARK: - Request Authorization
    
    @objc func requestAuthorization(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if #available(iOS 16.0, *) {
            Task {
                do {
                    try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
                    resolve("authorized")
                } catch {
                    reject("AUTH_ERROR", "Authorization failed: \(error.localizedDescription)", error)
                }
            }
        } else {
            reject("VERSION_ERROR", "Requires iOS 16+", nil)
        }
    }
    
    // MARK: - Check Authorization Status
    
    @objc func checkAuthStatus(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if #available(iOS 16.0, *) {
            switch AuthorizationCenter.shared.authorizationStatus {
            case .approved:
                resolve("approved")
            case .denied:
                resolve("denied")
            case .notDetermined:
                resolve("notDetermined")
            @unknown default:
                resolve("unknown")
            }
        } else {
            resolve("unsupported")
        }
    }
    
    // MARK: - Show App Picker (preserves previous selections)
    
    @objc func showAppPicker(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if #available(iOS 16.0, *) {
            DispatchQueue.main.async {
                guard let rootVC = UIApplication.shared.connectedScenes
                    .compactMap({ $0 as? UIWindowScene })
                    .first?.windows.first?.rootViewController else {
                    reject("UI_ERROR", "No root view controller", nil)
                    return
                }
                
                // Load existing selection so picker shows previously selected apps
                let existingSelection = SharedStore.shared.loadSelection()
                
                let picker = AppPickerView(
                    initialSelection: existingSelection,
                    onDone: { selection in
                        SharedStore.shared.saveSelection(selection)
                        let count = selection.applicationTokens.count + selection.categoryTokens.count
                        resolve(["count": count])
                    },
                    onCancel: {
                        resolve(["count": -1])
                    }
                )
                
                let hostingController = UIHostingController(rootView: picker)
                hostingController.modalPresentationStyle = .pageSheet
                rootVC.present(hostingController, animated: true)
            }
        } else {
            reject("VERSION_ERROR", "Requires iOS 16+", nil)
        }
    }
    
    // MARK: - Shield Apps (Lock)
    
    @objc func shieldApps(
        _ childName: String,
        resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if #available(iOS 16.0, *) {
            guard let selection = SharedStore.shared.loadSelection() else {
                reject("NO_SELECTION", "No apps selected. Use showAppPicker first.", nil)
                return
            }
            
            SharedStore.shared.childName = childName
            SharedStore.shared.isShielded = true
            
            store.shield.applications = selection.applicationTokens.isEmpty ? nil : selection.applicationTokens
            store.shield.applicationCategories = selection.categoryTokens.isEmpty
                ? nil
                : ShieldSettings.ActivityCategoryPolicy.specific(selection.categoryTokens)
            store.shield.webDomains = selection.webDomainTokens.isEmpty ? nil : selection.webDomainTokens
            
            resolve("shielded")
        } else {
            reject("VERSION_ERROR", "Requires iOS 16+", nil)
        }
    }
    
    // MARK: - Unshield Apps (Unlock)
    
    @objc func unshieldApps(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if #available(iOS 16.0, *) {
            SharedStore.shared.isShielded = false
            
            store.shield.applications = nil
            store.shield.applicationCategories = nil
            store.shield.webDomains = nil
            
            resolve("unshielded")
        } else {
            reject("VERSION_ERROR", "Requires iOS 16+", nil)
        }
    }
    
    // MARK: - Schedule Bedtime
    
    @objc func scheduleBedtime(
        _ hour: Int,
        minute: Int,
        resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if #available(iOS 16.0, *) {
            SharedStore.shared.bedtime = String(format: "%02d:%02d", hour, minute)
            
            let bedtimeComponent = DateComponents(hour: hour, minute: minute)
            let wakeComponent = DateComponents(hour: 6, minute: 0)
            
            let schedule = DeviceActivitySchedule(
                intervalStart: bedtimeComponent,
                intervalEnd: wakeComponent,
                repeats: true
            )
            
            do {
                try center.startMonitoring(
                    DeviceActivityName("bedtime"),
                    during: schedule
                )
                resolve("scheduled")
            } catch {
                reject("SCHEDULE_ERROR", "Failed to schedule: \(error.localizedDescription)", error)
            }
        } else {
            reject("VERSION_ERROR", "Requires iOS 16+", nil)
        }
    }
    
    // MARK: - Cancel Bedtime Schedule
    
    @objc func cancelBedtime(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if #available(iOS 16.0, *) {
            center.stopMonitoring([DeviceActivityName("bedtime")])
            SharedStore.shared.bedtime = nil
            resolve("cancelled")
        } else {
            reject("VERSION_ERROR", "Requires iOS 16+", nil)
        }
    }
    
    // MARK: - Get Shield Status
    
    @objc func getShieldStatus(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        resolve(SharedStore.shared.isShielded)
    }
    
    // MARK: - Get Selected App Count
    
    @objc func getSelectedCount(
        _ resolve: @escaping RCTPromiseResolveBlock,
        rejecter reject: @escaping RCTPromiseRejectBlock
    ) {
        if let selection = SharedStore.shared.loadSelection() {
            resolve(selection.applicationTokens.count + selection.categoryTokens.count)
        } else {
            resolve(0)
        }
    }
}

// MARK: - SwiftUI App Picker View (preserves selections)

@available(iOS 16.0, *)
struct AppPickerView: View {
    @State private var selection: FamilyActivitySelection
    var onDone: (FamilyActivitySelection) -> Void
    var onCancel: () -> Void
    
    @Environment(\.dismiss) var dismiss
    
    init(initialSelection: FamilyActivitySelection?, onDone: @escaping (FamilyActivitySelection) -> Void, onCancel: @escaping () -> Void) {
        _selection = State(initialValue: initialSelection ?? FamilyActivitySelection())
        self.onDone = onDone
        self.onCancel = onCancel
    }
    
    var body: some View {
        NavigationView {
            VStack {
                Text("\(selection.applicationTokens.count) apps selected")
                    .font(.subheadline)
                    .foregroundColor(.secondary)
                    .padding(.top, 8)
                
                FamilyActivityPicker(selection: $selection)
            }
            .navigationTitle("Select Apps to Lock")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        dismiss()
                        onCancel()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        dismiss()
                        onDone(selection)
                    }
                    .bold()
                }
            }
        }
    }
}
