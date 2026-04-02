# ChoreGuard — Expo Go Setup

Get ChoreGuard running on your phone in under 5 minutes.

## Prerequisites

- **Node.js** 18+ installed ([download](https://nodejs.org))
- **Expo Go** app on your phone ([iOS](https://apps.apple.com/app/expo-go/id982107779) | [Android](https://play.google.com/store/apps/details?id=host.exp.exponent))
- Phone and computer on the **same WiFi network**

## Quick Start

```bash
# 1. Copy the ChoreGuard folder to your computer, then cd into it
cd ChoreGuard

# 2. Install dependencies
npm install

# 3. Start Expo
npx expo start
```

A QR code will appear in your terminal.

- **iPhone**: Open your Camera app and scan the QR code
- **Android**: Open Expo Go and tap "Scan QR code"

The app will load on your phone!

## Troubleshooting

**"Unable to resolve module" errors:**
```bash
npx expo install --fix
```

**Fonts not loading:**
```bash
npx expo install expo-font @expo-google-fonts/nunito @expo-google-fonts/lilita-one
```

**Camera/gallery not working in Expo Go:**
Make sure you grant permissions when prompted. On iOS simulator, the camera won't work but gallery will.

**Can't connect to dev server:**
- Ensure phone and computer are on the same WiFi
- Try pressing `s` in terminal to switch to Expo Go mode
- Try `npx expo start --tunnel` if same-network isn't working

## Project Structure

```
ChoreGuard/
├── App.js              ← Full app (all screens, all features)
├── app.json            ← Expo config
├── package.json        ← Dependencies
├── ARCHITECTURE.md     ← Technical design doc
└── README.md           ← You are here
```

## What Works in Expo Go

✅ Full kid & parent views
✅ Setup flow (parent/guardian role, add first child)  
✅ Task library with 40+ pre-built chores & homework  
✅ Custom task creation with due date & 24hr time  
✅ Photo proof (camera + gallery via expo-image-picker)  
✅ Proof review with approve/reject + rejection reasons  
✅ Multi-child support with per-child task lists  
✅ Full calendar with task/goal/birthday indicators  
✅ Birthday reminders (30-day lookahead)  
✅ Long-term family goals with milestones  
✅ Emoji customization (300+ emojis, 8 categories)  
✅ PIN-protected parent access  
✅ Manual app lock/unlock toggle  
✅ Task removal and bulk clear  

## What Requires Native Build (Phase 2+)

❌ Actual screen lock / app blocking (needs native modules)  
❌ Multi-device sync (needs Firebase backend)  
❌ Push notifications (needs FCM setup)  
❌ Persistent storage (currently in-memory only)  

See ARCHITECTURE.md for the full technical roadmap.

## Adding Persistence (Optional Quick Win)

To save data between app restarts, you can add AsyncStorage.
The package is already in package.json. Wrap state with:

```js
import AsyncStorage from '@react-native-async-storage/async-storage';

// Save
await AsyncStorage.setItem('tasks', JSON.stringify(tasks));

// Load
const saved = await AsyncStorage.getItem('tasks');
if (saved) setTasks(JSON.parse(saved));
```
