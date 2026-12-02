import DeviceActivity
import FamilyControls
import ManagedSettings
import SwiftUI
import UIKit

/// React Native bridge module that exposes FamilyControls / Screen Time
/// to JavaScript. Called via NativeModules.ScreenLockModule in App.js.
@objc(ScreenLockModule)
@available(iOS 16.0, *)
class ScreenLockModule: NSObject {

    private let store = ManagedSettingsStore(named: .init("group.com.choreguard.app"))
    private let sharedStore = SharedStore.shared

    @objc static func requiresMainQueueSetup() -> Bool { return true }

    // MARK: - Authorization

    @objc func requestAuthorization(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        Task { @MainActor in
            do {
                try await AuthorizationCenter.shared.requestAuthorization(for: .individual)
                resolve("authorized")
            } catch {
                resolve("denied")
            }
        }
    }

    @objc func checkAuthStatus(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        let status = AuthorizationCenter.shared.authorizationStatus
        switch status {
        case .approved:        resolve("approved")
        case .denied:          resolve("denied")
        case .notDetermined:   resolve("notDetermined")
        @unknown default:      resolve("unknown")
        }
    }

    // MARK: - App Picker

    /// Presents the FamilyActivityPicker. Resolves with { count: N } after
    /// the user dismisses the sheet, where N is the number of selected apps.
    @objc func showAppPicker(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        DispatchQueue.main.async {
            guard let rootVC = UIApplication.shared.connectedScenes
                .compactMap({ $0 as? UIWindowScene })
                .first?.windows.first?.rootViewController
            else {
                resolve(["count": self.sharedStore.selectedCount])
                return
            }

            let pickerVC = AppPickerHostingController(sharedStore: self.sharedStore) { count in
                resolve(["count": count])
            }
            pickerVC.modalPresentationStyle = .formSheet
            rootVC.present(pickerVC, animated: true)
        }
    }

    // MARK: - Shield / Unshield

    @objc func shieldApps(
        _ childName: String,
        resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        sharedStore.childName = childName
        if let selection = sharedStore.selection {
            store.shield.applications = selection.applicationTokens
            store.shield.webDomains = selection.webDomainTokens
            store.shield.applicationCategories = ShieldSettings.ActivityCategoryPolicy.specific(
                selection.categoryTokens
            )
        }
        resolve(nil)
    }

    @objc func unshieldApps(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        store.clearAllSettings()
        // Also clear the default (unnamed) store: earlier builds shielded apps
        // there, and iOS unions shields across all stores, so a block left on
        // the default store would otherwise persist forever and ignore unshield.
        ManagedSettingsStore().clearAllSettings()
        resolve(nil)
    }

    // MARK: - Bedtime Schedule

    @objc func scheduleBedtime(
        _ hour: NSNumber,
        minute: NSNumber,
        resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        let h = hour.intValue, m = minute.intValue
        let activityName = DeviceActivityName("bedtime")
        let schedule = DeviceActivitySchedule(
            intervalStart: DateComponents(hour: h, minute: m),
            intervalEnd: DateComponents(hour: h, minute: m, second: 1),
            repeats: true
        )
        do {
            try DeviceActivityCenter().startMonitoring(activityName, during: schedule)
            resolve(nil)
        } catch {
            resolve(nil)
        }
    }

    @objc func cancelBedtime(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        DeviceActivityCenter().stopMonitoring([DeviceActivityName("bedtime")])
        resolve(nil)
    }

    // MARK: - Utilities

    @objc func getSelectedCount(
        _ resolve: @escaping RCTPromiseResolveBlock,
        reject: @escaping RCTPromiseRejectBlock
    ) {
        resolve(sharedStore.selectedCount)
    }
}

// MARK: - FamilyActivityPicker UIKit host

private class AppPickerHostingController: UIHostingController<AppPickerView> {
    init(sharedStore: SharedStore, onDismiss: @escaping (Int) -> Void) {
        super.init(rootView: AppPickerView(sharedStore: sharedStore, onDismiss: onDismiss))
    }
    @MainActor required dynamic init?(coder aDecoder: NSCoder) { fatalError() }
}

private struct AppPickerView: View {
    let sharedStore: SharedStore
    let onDismiss: (Int) -> Void

    @State private var selection = FamilyActivitySelection()
    @Environment(\.presentationMode) private var presentationMode

    var body: some View {
        NavigationView {
            FamilyActivityPicker(selection: $selection)
                .navigationTitle("Select Apps to Lock")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done") {
                            sharedStore.selection = selection
                            let count = selection.applicationTokens.count
                            presentationMode.wrappedValue.dismiss()
                            onDismiss(count)
                        }
                    }
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancel") {
                            presentationMode.wrappedValue.dismiss()
                            onDismiss(sharedStore.selectedCount)
                        }
                    }
                }
        }
        .onAppear {
            if let saved = sharedStore.selection { selection = saved }
        }
    }
}
