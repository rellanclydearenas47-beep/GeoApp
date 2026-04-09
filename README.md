# GeoAttend – Smart Geo-Tag Attendance System
### Camarines Sur Polytechnic Colleges (CSPC)

A fully functional **frontend-only** prototype for tracking institutional attendance
using geo-tagging, selfie capture, and geo-fencing.

---

## 📁 File Structure

```
geo-attendance/
├── index.html   ← Main HTML (all pages/sections)
├── style.css    ← Styling (dark theme, responsive)
├── app.js       ← All JavaScript logic
└── README.md    ← This file
```

---

## 🚀 How to Run (VS Code + Live Server)

### Method 1 — Live Server (Recommended)
1. **Open VS Code**
2. Go to **File → Open Folder** and select the `geo-attendance` folder
3. Install the **Live Server** extension:
   - Press `Ctrl+Shift+X` (Extensions panel)
   - Search `Live Server` by Ritwick Dey → Install
4. Open `index.html` in the editor
5. Click **"Go Live"** in the bottom-right status bar
6. The app opens at `http://127.0.0.1:5500` in your browser

### Method 2 — Direct Browser
1. Open the `geo-attendance` folder
2. Double-click `index.html`
> ⚠️ Camera may not work with `file://` protocol in some browsers.
> Use Live Server for full functionality.

---

## 🌐 Browser Permissions Required

When the app loads, allow these when prompted:

| Permission | Used For |
|---|---|
| **Camera** | Selfie capture (Step 1 of Check-In) |
| **Location** | GPS geo-tagging (Step 2 of Check-In) |

---

## 🔐 Login

- Enter **any email address** (e.g. `student@cspc.edu.ph`)
- Enter **any password** (minimum 6 characters)
- Click **Sign In**

> This is a demo system — no real authentication is performed.

---

## ✅ How to Check In

1. Go to the **Check-In** tab
2. **Step 1 – Selfie**: Click "Open Camera" → allow camera → click "Take Photo"
3. **Step 2 – Location**: Click "Get My Location" → allow location access
4. **Step 3 – Submit**: If all checks pass, click "Record Attendance"
5. A success screen confirms your check-in

---

## 📍 Geo-Fence Configuration

In `app.js`, find the `CONFIG` object at the top:

```js
const CONFIG = {
  CSPC_LAT:              13.6218,   // Campus latitude
  CSPC_LNG:             123.1948,   // Campus longitude
  ALLOWED_RADIUS_METERS: 500,       // Geo-fence radius in metres
  DEMO_MODE:             true,      // true = bypass geo-fence for demo
};
```

- Set `DEMO_MODE: false` to enforce real geo-fencing
- Adjust `ALLOWED_RADIUS_METERS` to change the allowed area

---

## 💾 Data Storage

All data is stored **only in your browser**:

| Key | Storage | Content |
|---|---|---|
| `ga_session` | sessionStorage | Current login session |
| `ga_records` | localStorage | Attendance records (JSON array) |
| `ga_remember_email` | localStorage | Remembered email |

> Data is cleared when you clear browser storage or click "Clear All" in History.

---

## 🧪 Demo Seed Data

To pre-populate 7 days of demo records for testing History & Analytics,
open `app.js` and uncomment the last two lines:

```js
// Uncomment to seed:
document.addEventListener("DOMContentLoaded", seedDemoData);
```

---

## 📱 Mobile Support

The app is fully responsive. Open it on your phone's browser for
the best mobile experience (camera and GPS work natively).

---

## 🛠️ Features Implemented

- [x] Login system (simulated, any credentials)
- [x] Dashboard with live clock and status
- [x] Camera / selfie capture (real getUserMedia API)
- [x] Face recognition simulation
- [x] GPS geo-tagging (real Geolocation API)
- [x] Geo-fence check (Haversine formula)
- [x] Attendance check-in with validation
- [x] Offline mode detection
- [x] Sync simulation
- [x] Attendance history with selfie previews
- [x] Basic analytics with bar chart
- [x] Error handling (camera denied, GPS denied)
- [x] Toast notifications
- [x] Success overlay animation
- [x] Mobile responsive layout
- [x] Step-by-step check-in wizard
- [x] All data in localStorage (no backend)

---

*Built as a frontend-only prototype. No backend, no database, no frameworks.*
