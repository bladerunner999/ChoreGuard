import FamilyControls
import Foundation

/// Shared data store backed by the App Group UserDefaults.
/// Used by both the main app and the three extensions to share state.
class SharedStore {
    static let shared = SharedStore()
    let defaults = UserDefaults(suiteName: "group.com.choreguard.app")!

    // MARK: - Child name (shown on shield screen)

    var childName: String {
        get { defaults.string(forKey: "childName") ?? "there" }
        set { defaults.set(newValue, forKey: "childName"); defaults.synchronize() }
    }

    // MARK: - FamilyActivitySelection (apps to shield)

    var selection: FamilyActivitySelection? {
        get {
            guard let data = defaults.data(forKey: "selectedApps") else { return nil }
            return try? PropertyListDecoder().decode(FamilyActivitySelection.self, from: data)
        }
        set {
            guard let sel = newValue,
                  let data = try? PropertyListEncoder().encode(sel)
            else {
                defaults.removeObject(forKey: "selectedApps")
                defaults.synchronize()
                return
            }
            defaults.set(data, forKey: "selectedApps")
            defaults.synchronize()
        }
    }

    var selectedCount: Int {
        return selection?.applicationTokens.count ?? 0
    }
}
