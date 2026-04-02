# ChoreGuard — Architecture & Technical Design

## How the Screen Lock Works

The screen lock mechanism differs by platform, and both require specific OS-level permissions.

### Android — Accessibility Service + UsageStats

Android provides the most flexibility for app-blocking. ChoreGuard would use a layered approach:

1. **UsageStatsManager** — Detects which app the child just opened by polling foreground activity every 500ms.
2. **Accessibility Service** — Listens for `TYPE_WINDOW_STATE_CHANGED` events, which fire when any app opens. When a blocked app is detected, ChoreGuard immediately launches a full-screen overlay.
3. **Overlay (SYSTEM_ALERT_WINDOW)** — A persistent lock screen overlay sits on top of the blocked app showing "This app is locked — complete your tasks!" with a redirect back to ChoreGuard.
4. **Device Admin / Device Policy Manager** — Optional elevated mode that can prevent app uninstalls and restrict settings access. Useful for younger children.

The flow: Child taps YouTube → Android fires accessibility event → ChoreGuard detects "com.google.android.youtube" is on the blocked list → Instantly pushes a full-screen overlay → Child sees the lock screen.

### iOS — Screen Time API (FamilyControls Framework)

Apple introduced dedicated parental control APIs in iOS 15+:

1. **FamilyControls** — Requests authorization from a parent's iCloud account. Once approved, the app can manage screen time for the child.
2. **ManagedSettings** — Creates a `ShieldConfiguration` that blocks specified apps. The OS itself prevents the app from launching and shows a shield/block screen.
3. **DeviceActivityMonitor** — Runs a background extension that monitors app usage schedules and triggers shield activation/deactivation based on ChoreGuard's rules.

The flow: Parent authorizes via FamilyControls → ChoreGuard sets `ManagedSettings.Store().shield.applications = [blockedApps]` → iOS itself enforces the block at the OS level → When all tasks are approved, ChoreGuard removes the shield.

iOS is more restrictive but more secure — the child genuinely cannot bypass the block without the parent's iCloud credentials.

---

## How Kid & Parent Apps Interact

This is a two-device, real-time system. Here's the architecture:

### Option A: Firebase (Recommended for MVP)

```
┌─────────────┐          ┌──────────────────┐          ┌──────────────┐
│  Kid Device  │◄────────►│  Firebase Cloud   │◄────────►│Parent Device │
│             │          │                  │          │              │
│ - Task list  │  sync    │ - Firestore DB   │  sync    │ - Dashboard  │
│ - Submit     │◄────────►│ - Cloud Storage  │◄────────►│ - Approve    │
│   proof      │          │ - Auth           │          │ - Add tasks  │
│ - Lock state │  push    │ - Cloud Functions│  push    │ - Unlock     │
│              │◄─────────│ - FCM            │─────────►│              │
└─────────────┘          └──────────────────┘          └──────────────┘
```

- **Firestore** provides real-time sync — when a parent approves a task, the kid's device updates within 1-2 seconds.
- **Cloud Storage** holds photo proofs.
- **Cloud Functions** handle business logic (auto-unlock when all tasks approved, birthday notification scheduling, etc.).
- **FCM (Firebase Cloud Messaging)** sends push notifications ("Your child submitted proof for 'Clean room'!").

### Option B: Supabase (Open-source alternative)

Same architecture using Supabase's Postgres + Realtime subscriptions + Storage + Edge Functions. Good if you want to own your data.

### Authentication Flow

```
Parent Setup:
1. Parent creates account (email/password or Google/Apple Sign-In)
2. Creates family group → gets a Family Code (e.g., "SMITH-7X4K")
3. Adds children (name, avatar, birthday)

Kid Device Setup:
1. Install ChoreGuard on kid's device
2. Enter Family Code to link to parent's family
3. Parent approves the device link from their app
4. Screen lock activates on kid's device
```

### Real-Time Sync Model

```
Parent adds task      → Firestore write → Kid device auto-syncs
Kid submits proof     → Firestore write + photo upload → Parent gets push notification
Parent approves       → Firestore write → Kid device auto-syncs → Lock state recalculates
Parent force-unlocks  → Firestore write → Kid device immediately unlocks
```

---

## Data We Collect

### User Data

| Data Point | Purpose | Storage | Sensitivity |
|---|---|---|---|
| Parent email & password | Authentication | Firebase Auth (encrypted) | High |
| Parent name | Display in app | Firestore | Medium |
| Child name | Display in app | Firestore | Medium |
| Child avatar emoji | Personalization | Firestore | Low |
| Child birthday | Birthday reminders | Firestore | Medium |
| Role (parent/guardian) | Permission level | Firestore | Low |
| Family code | Device linking | Firestore | Medium |

### Task Data

| Data Point | Purpose | Storage | Sensitivity |
|---|---|---|---|
| Task text & type | Display and categorization | Firestore | Low |
| Due date & time | Scheduling and calendar | Firestore | Low |
| Completion status | Track progress | Firestore | Low |
| Proof text | Verification by parent | Firestore | Low |
| Proof photo | Visual verification | Cloud Storage (encrypted) | Medium |
| Rejection reason | Feedback to child | Firestore | Low |
| Timestamps | Audit trail | Firestore | Low |

### Device Data

| Data Point | Purpose | Storage | Sensitivity |
|---|---|---|---|
| Device ID | Link device to child profile | Firestore | Medium |
| Push notification token | Send notifications | Firestore | Medium |
| Blocked app list | Enforce screen lock | Local device + Firestore | Low |
| Lock/unlock state | Screen lock enforcement | Firestore + Local | Low |

### What We Do NOT Collect

- Location data
- Contacts or call logs
- Message content
- Browsing history
- App usage duration/analytics (beyond open/blocked)
- Microphone or camera (beyond proof photos)
- Any data from blocked apps

### Privacy Principles

1. **Minimal collection** — Only what's needed for the app to function
2. **Photo proofs auto-delete** — Purge after 30 days or on task removal
3. **Child data protected** — COPPA compliant, no third-party sharing
4. **Parent controls everything** — Full data export and account deletion
5. **Local-first where possible** — Lock state cached on device for offline function

---

## Database Schema (Firestore)

```
families/{familyId}
  ├── name: "Smith Family"
  ├── code: "SMITH-7X4K"
  ├── createdAt: timestamp
  │
  ├── members/{memberId}
  │     ├── name: "Mom"
  │     ├── role: "parent" | "guardian"
  │     ├── email: "mom@email.com"
  │     └── deviceTokens: ["fcm_token_1"]
  │
  ├── children/{childId}
  │     ├── name: "Alex"
  │     ├── emoji: "👦"
  │     ├── birthday: "2015-06-15"
  │     ├── deviceId: "device_abc123"
  │     └── lockedApps: ["com.youtube", "com.roblox"]
  │
  ├── tasks/{taskId}
  │     ├── childId: "child_1"
  │     ├── label: "Clean your room"
  │     ├── type: "chore" | "homework"
  │     ├── status: "todo" | "submitted" | "approved" | "rejected"
  │     ├── dueDate: "2026-03-15"
  │     ├── dueTime: "14:30"
  │     ├── proofText: "I cleaned everything!"
  │     ├── proofPhotoUrl: "gs://bucket/proof_123.jpg"
  │     ├── rejectionReason: null
  │     ├── createdAt: timestamp
  │     └── updatedAt: timestamp
  │
  └── goals/{goalId}
        ├── title: "Read 20 books this year"
        ├── description: "Any books from the school reading list"
        ├── childId: null (family-wide) | "child_1"
        ├── deadline: "2026-12-31"
        └── milestones: [{text: "5 books", done: true}, ...]
```

---

## Tech Stack Recommendation

| Layer | Technology | Why |
|---|---|---|
| Frontend | React Native + Expo | Cross-platform, fast iteration, Expo Go for testing |
| Navigation | Expo Router | File-based routing, deep linking support |
| State | Zustand + React Query | Lightweight, real-time sync friendly |
| Backend | Firebase | Real-time sync, auth, storage, push notifications |
| Screen Lock (Android) | Native module (Kotlin) | Accessibility Service requires native code |
| Screen Lock (iOS) | Native module (Swift) | FamilyControls requires native code |
| Notifications | Firebase Cloud Messaging | Cross-platform push |
| Analytics | PostHog (optional) | Privacy-friendly, self-hostable |

### Development Phases

**Phase 1 — MVP (What we're building now)**
- Parent + kid views on same device (Expo Go demo)
- Local state, no backend
- UI/UX validation

**Phase 2 — Multi-Device**
- Firebase backend, real-time sync
- Separate parent/kid apps (or mode switching)
- Push notifications
- Photo proof with cloud storage

**Phase 3 — Screen Lock**
- Android Accessibility Service native module
- iOS FamilyControls native module
- Requires Expo Dev Client (not Expo Go) for native modules
- App store submission with parental control category

**Phase 4 — Polish**
- Reward system / streak tracking
- Multiple family support
- Chore rotation scheduling
- Allowance/points integration
