# ChoreGuard — Claude Code Context

## What This App Does
ChoreGuard is a React Native + Expo parental control app. Parents assign chores to children; the child's apps stay locked (via iOS Screen Time / FamilyControls) until all chores are approved by the parent. The child submits photo proof; the parent reviews and approves/rejects.

## Key Identifiers
- **Bundle ID**: `com.choreguard.app`
- **Firebase Project**: `choreguard` (project ID)
- **EAS Project ID**: `48de9aeb-891a-4869-aa1f-74bf659c7b14`
- **APNs Key ID**: `C5R644DRTX` (stored in `functions/.env` as `APNS_KEY`)
- **Cloud Functions region**: `us-central1`

## Tech Stack
- React Native + Expo SDK 54, prebuild (not Expo Go)
- Single-file frontend: `App.js` (~1100 lines)
- `@react-native-firebase/messaging` v24 for FCM tokens + silent push
- `expo-notifications` for local notification display and badges only
- Firebase Firestore + Cloud Functions v2 (Node.js 24) + Cloud Storage
- iOS Screen Time via FamilyControls framework (requires Apple approval — pending)
- iOS native: Swift AppDelegate + Objective-C FirebaseInitializer.m

## Firestore Collections
```
users/{uid}               — pushToken (FCM), familyId, role, childId
families/{familyId}/      — family metadata
  notifications/{id}      — triggers sendPushNotification Cloud Function
members/{familyId}_{childId} — currentShieldState ("locked"/"unlocked"), legacyChildId
chores/{choreId}          — title, status, childId, familyId, removed
proofSubmissions/{id}     — status ("pending"/"approved"/"rejected"), choreId, childId, familyId
processedEvents/{id}      — idempotency keys for approveChore / rejectChore
```

## Architecture Decisions (non-obvious)

### FCM Token Flow
`messaging().requestPermission()` is called instead of `Notifications.requestPermissionsAsync()` — this lets Firebase own the APNs registration flow so its swizzler intercepts `didRegisterForRemoteNotificationsWithDeviceToken` before expo-notifications can. If you call `Notifications.requestPermissionsAsync()` first, `messaging().getToken()` hangs indefinitely.

### Firebase Init Timing
`FirebaseInitializer.m` calls `[FIRApp configure]` in an Objective-C `+load` method. This runs before any Swift code or React Native module registration — required because @react-native-firebase native modules access Firebase during registration (before AppDelegate runs).

### Shield State
`members/{familyId}_{childId}` — the familyId is NOT stored as a field in this doc, only encoded in the document ID. `sendShieldCommand` Cloud Function parses it with `indexOf("_")` on `event.params.memberId`.

### Silent Push for Shield
When `currentShieldState` changes, `sendShieldCommand` sends a silent FCM push (`content-available: 1`, `apns-priority: 5`) with `data: { action: "shield"|"unshield" }`. `AppDelegate.swift` routes this to `BackgroundShieldHandler.shared` before passing to Expo.

### Chore Approval Logic
`approveChore` Cloud Function only unlocks the child's apps if ALL chores for that child (where `removed == false`) have `status == "approved"`. Otherwise it sends an encouragement notification.

## CocoaPods Note
CocoaPods 1.16.2 + Xcode 16.3 compatibility issue. Fix: add `70 => 'Xcode 16.3'` to COMPATIBILITY_VERSION_BY_OBJECT_VERSION in:
`/opt/homebrew/Cellar/cocoapods/1.16.2_2/libexec/gems/xcodeproj-1.27.0/lib/xcodeproj/constants.rb`

## Pending / Known Issues
- **Family Controls Distribution entitlement**: Waiting for Apple approval before TestFlight
- **processedEvents TTL**: No TTL policy set yet (Firestore TTL on `processedAt` field)
- **@react-native-firebase v21 deprecation**: Namespaced API (`messaging()`) deprecated, modular API preferred — low priority until v22
- **APNs key security**: `APNS_KEY` is in `functions/.env` plain text, should move to Google Cloud Secret Manager
