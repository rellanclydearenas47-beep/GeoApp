/* ============================================================
   GeoAttend – CSPC Smart Attendance System
   app.js  |  Vanilla JavaScript, No Frameworks, No Backend
   All data stored in localStorage / sessionStorage
   ============================================================ */

"use strict";

/* ==============================================================
   CONFIGURATION
   ==============================================================
   CSPC Main Campus coordinates (Naga City, Camarines Sur)
   Adjust ALLOWED_RADIUS_METERS to change the geo-fence radius.
   For development/testing, DEMO_MODE bypasses the geo-fence.
============================================================== */
const CONFIG = {
  CSPC_LAT:              13.6218,   // CSPC latitude
  CSPC_LNG:             123.1948,   // CSPC longitude
  ALLOWED_RADIUS_METERS: 500,       // geo-fence radius in meters
  DEMO_MODE:             true,      // true = bypass geo-fence (for demo)
  INSTITUTION:          "Camarines Sur Polytechnic Colleges",
  SHORT_NAME:           "CSPC",
};

/* ==============================================================
   STATE
   In-memory state for the current session.
============================================================== */
let state = {
  selfieBase64: null,   // captured selfie as data URL
  gpsLat:       null,   // current latitude
  gpsLng:       null,   // current longitude
  gpsAccuracy:  null,   // GPS accuracy in metres
  insideFence:  false,  // whether user is inside geo-fence
  cameraStream: null,   // active MediaStream
};

/* ==============================================================
   STORAGE HELPERS
   Wrap localStorage calls so we can catch quota errors.
============================================================== */
const Storage = {
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { console.error("Storage.set failed:", e); return false; }
  },
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  },
  remove(key) { try { localStorage.removeItem(key); } catch (e) {} },
};

/* ==============================================================
   ATTENDANCE RECORDS
   Records stored as an array in localStorage under "ga_records".
============================================================== */
const Records = {
  all()           { return Storage.get("ga_records", []); },
  add(record)     {
    const list = this.all();
    list.unshift(record);          // newest first
    return Storage.set("ga_records", list);
  },
  clear()         { Storage.remove("ga_records"); },
  todayCount() {
    const today = new Date().toDateString();
    return this.all().filter(r => new Date(r.timestamp).toDateString() === today).length;
  },
};

/* ==============================================================
   AUTHENTICATION (SIMULATED)
   No real server – stores session in sessionStorage.
   Accepts any email + any non-empty password.
============================================================== */
const Auth = {
  SESSION_KEY: "ga_session",

  login(email) {
    const session = { email, loginAt: Date.now() };
    sessionStorage.setItem(this.SESSION_KEY, JSON.stringify(session));
    Storage.set("ga_remember_email", email);   // for "remember me"
    return session;
  },
  logout() { sessionStorage.removeItem(this.SESSION_KEY); },
  current() {
    try { return JSON.parse(sessionStorage.getItem(this.SESSION_KEY)); }
    catch (e) { return null; }
  },
  isLoggedIn() { return !!this.current(); },
};

/* ==============================================================
   DOM HELPERS
============================================================== */
const $ = id => document.getElementById(id);

function showEl(id)  { const el = $(id); if (el) el.classList.remove("hidden"); }
function hideEl(id)  { const el = $(id); if (el) el.classList.add("hidden"); }
function setText(id, text) { const el = $(id); if (el) el.textContent = text; }

/* ==============================================================
   TOAST NOTIFICATIONS
   Small floating messages at the bottom of the screen.
============================================================== */
function showToast(message, type = "success", duration = 3000) {
  const toast = $("toast");
  toast.textContent = message;
  toast.className = `toast toast-${type}`;
  toast.classList.remove("hidden");
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add("hidden"), duration);
}

/* ==============================================================
   ALERT BANNERS
   Inline alerts inside a specific container.
============================================================== */
function showAlert(containerId, message, type = "error") {
  const el = $(containerId);
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.innerHTML = `<span>${type === "error" ? "❌" : type === "success" ? "✅" : "⚠️"}</span> ${message}`;
  el.classList.remove("hidden");
}

function hideAlert(containerId) { hideEl(containerId); }

/* ==============================================================
   LOADING SCREEN
============================================================== */
function hideLoadingScreen() {
  const screen = $("loadingScreen");
  screen.classList.add("fade-out");
  setTimeout(() => screen.classList.add("hidden"), 500);
}

/* ==============================================================
   LIVE CLOCK
   Updates every second while on the dashboard.
============================================================== */
let clockInterval = null;

function startClock() {
  const el = $("liveTime");
  if (!el) return;
  function tick() {
    const now = new Date();
    el.textContent = now.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  tick();
  clearInterval(clockInterval);
  clockInterval = setInterval(tick, 1000);
}

/* ==============================================================
   NAVIGATION / PAGE SWITCHING
   Handles both desktop nav tabs and mobile nav buttons.
============================================================== */
function switchTab(clickedEl, targetId, fromCode = false) {
  // Hide all app pages
  document.querySelectorAll(".app-page").forEach(p => p.classList.add("hidden"));
  // Show target
  const target = $(targetId);
  if (target) target.classList.remove("hidden");

  // Update desktop tab states
  document.querySelectorAll(".nav-tab").forEach(t => {
    t.classList.toggle("active", t.dataset.target === targetId);
  });
  // Update mobile tab states
  document.querySelectorAll(".mnav-btn").forEach(t => {
    t.classList.toggle("active", t.dataset.target === targetId);
  });

  // Page-specific init
  if (targetId === "dashPage")      refreshDashboard();
  if (targetId === "historyPage")   renderHistory();
  if (targetId === "analyticsPage") renderAnalytics();

  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ==============================================================
   APP INIT
   Called on page load. Decides whether to show login or dashboard.
============================================================== */
function initApp() {
  // Show loading screen, then decide route
  setTimeout(() => {
    hideLoadingScreen();
    if (Auth.isLoggedIn()) {
      showMainApp();
    } else {
      showLoginPage();
      prefillRememberedEmail();
    }
  }, 2000); // Simulated 2-second loading
}

function showLoginPage() {
  hideEl("mainApp");
  showEl("loginPage");
}

function showMainApp() {
  hideEl("loginPage");
  showEl("mainApp");
  checkOfflineMode();
  refreshDashboard();
  startClock();

  // Set avatar letter
  const session = Auth.current();
  if (session) {
    const letter = session.email.charAt(0).toUpperCase();
    const avatar = $("navAvatar");
    if (avatar) avatar.textContent = letter;
  }
}

function prefillRememberedEmail() {
  const remembered = Storage.get("ga_remember_email");
  if (remembered) {
    const emailInput = $("loginEmail");
    if (emailInput) emailInput.value = remembered;
    const cb = $("rememberMe");
    if (cb) cb.checked = true;
  }
}

/* ==============================================================
   LOGIN HANDLER
============================================================== */
function handleLogin() {
  const email    = $("loginEmail").value.trim();
  const password = $("loginPassword").value;
  const btn      = $("loginBtn");

  // Basic validation
  if (!email) { showAlert("loginAlert", "Please enter your email address.", "error"); return; }
  if (!isValidEmail(email)) { showAlert("loginAlert", "Please enter a valid email address.", "error"); return; }
  if (!password) { showAlert("loginAlert", "Please enter your password.", "error"); return; }
  if (password.length < 6) { showAlert("loginAlert", "Password must be at least 6 characters.", "error"); return; }

  // Simulate loading
  btn.querySelector(".btn-text").classList.add("hidden");
  btn.querySelector(".btn-loader").classList.remove("hidden");
  btn.disabled = true;
  hideAlert("loginAlert");

  setTimeout(() => {
    Auth.login(email);
    btn.querySelector(".btn-text").classList.remove("hidden");
    btn.querySelector(".btn-loader").classList.add("hidden");
    btn.disabled = false;
    showToast("Welcome! Logged in successfully 🎉", "success");
    showMainApp();
  }, 1200); // Simulated network delay
}

function handleLogout() {
  // Stop camera if active
  stopCamera();
  Auth.logout();
  resetCheckInState();
  showToast("Logged out successfully.", "success");
  setTimeout(() => showLoginPage(), 500);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function togglePassword() {
  const input = $("loginPassword");
  input.type = input.type === "password" ? "text" : "password";
}

/* ==============================================================
   OFFLINE MODE DETECTION
   navigator.onLine is used as a simple indicator.
============================================================== */
function checkOfflineMode() {
  const isOffline = !navigator.onLine;

  if (isOffline) {
    showEl("offlineBadge");
    showEl("offlineModeNotice");
  } else {
    hideEl("offlineBadge");
    hideEl("offlineModeNotice");
  }
}

// Listen for online/offline events
window.addEventListener("online",  () => { showToast("Back online! ✅", "success"); checkOfflineMode(); });
window.addEventListener("offline", () => { showToast("You are offline. Attendance will be saved locally. ⚡", "warn", 5000); checkOfflineMode(); });

function simulateSync() {
  showToast("Syncing records…", "warn");
  setTimeout(() => {
    showToast("All records synced to server! ✅", "success");
  }, 2000);
}

/* ==============================================================
   DASHBOARD REFRESH
   Updates all dynamic data on the dashboard.
============================================================== */
function refreshDashboard() {
  const session  = Auth.current();
  const records  = Records.all();
  const lastRec  = records[0];
  const todayRec = Records.todayCount();

  if (session) {
    setText("dashEmail",  session.email);
    const letter = session.email.charAt(0).toUpperCase();
    const avatar = $("navAvatar");
    if (avatar) avatar.textContent = letter;
  }

  // Date display
  const now = new Date();
  setText("dashDate", now.toLocaleDateString("en-PH", { weekday: "long", year: "numeric", month: "long", day: "numeric" }));

  // Last check-in
  if (lastRec) {
    const d = new Date(lastRec.timestamp);
    setText("dashLastCheckin", d.toLocaleString("en-PH", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }));
  } else {
    setText("dashLastCheckin", "None yet");
  }

  setText("dashTotal", records.length);

  // Status hero
  const statusGlow  = $("statusGlow");
  const statusIcon  = $("statusIcon");
  const statusTitle = $("statusTitle");
  const statusSub   = $("statusSub");
  const statusBadge = $("statusBadge");

  if (todayRec > 0) {
    statusGlow.className  = "status-glow checked";
    statusIcon.textContent = "✅";
    statusTitle.textContent = "Checked In Today";
    statusSub.textContent   = `You have ${todayRec} check-in(s) recorded today.`;
    statusBadge.textContent = "PRESENT";
    statusBadge.className   = "status-badge checked";
  } else {
    statusGlow.className  = "status-glow pending";
    statusIcon.textContent = "⏳";
    statusTitle.textContent = "Not Checked In";
    statusSub.textContent   = "Complete the check-in process to mark your attendance.";
    statusBadge.textContent = "PENDING";
    statusBadge.className   = "status-badge";
  }

  startClock();
}

/* ==============================================================
   CAMERA / SELFIE MODULE
============================================================== */

/**
 * Start the device camera and show the live feed.
 */
async function startCamera() {
  const startBtn   = $("startCameraBtn");
  const captureBtn = $("captureBtn");

  startBtn.disabled = true;
  startBtn.textContent = "⏳ Opening camera…";

  try {
    // Request front-facing camera if available
    const constraints = {
      video: {
        facingMode: "user",
        width:  { ideal: 640 },
        height: { ideal: 480 },
      },
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    state.cameraStream = stream;

    const video = $("cameraFeed");
    video.srcObject = stream;

    showEl("cameraContainer");
    hideEl("selfiePreviewWrap");
    hideEl("faceRecognitionStatus");

    startBtn.classList.add("hidden");
    captureBtn.classList.remove("hidden");
    hideEl("retakeBtn");

    showToast("Camera ready. Position your face in the frame 📷", "success");

  } catch (err) {
    startBtn.disabled    = false;
    startBtn.textContent = "📷 Open Camera";
    handleCameraError(err);
  }
}

/**
 * Stop the camera stream and release hardware.
 */
function stopCamera() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach(t => t.stop());
    state.cameraStream = null;
  }
  const video = $("cameraFeed");
  if (video) video.srcObject = null;
}

/**
 * Capture a frame from the video feed and store as base64.
 */
function captureSelfie() {
  const video  = $("cameraFeed");
  const canvas = $("captureCanvas");

  if (!video || !video.srcObject) {
    showToast("Camera is not active. Please open the camera first.", "error");
    return;
  }

  canvas.width  = video.videoWidth  || 640;
  canvas.height = video.videoHeight || 480;

  const ctx = canvas.getContext("2d");
  // Mirror the canvas to match the un-mirrored orientation
  ctx.translate(canvas.width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.7);
  state.selfieBase64 = dataUrl;

  // Show preview
  const preview = $("selfiePreview");
  preview.src = dataUrl;
  showEl("selfiePreviewWrap");
  hideEl("cameraContainer");

  // Hide/show buttons
  hideEl("captureBtn");
  showEl("retakeBtn");
  $("startCameraBtn").classList.add("hidden");

  // Stop camera stream
  stopCamera();

  // Simulate facial recognition
  runFaceRecognitionSim();
}

/**
 * Allow user to retake the selfie.
 */
function retakeSelfie() {
  state.selfieBase64 = null;
  hideEl("selfiePreviewWrap");
  hideEl("faceRecognitionStatus");
  hideEl("retakeBtn");

  const startBtn = $("startCameraBtn");
  startBtn.classList.remove("hidden");
  startBtn.disabled    = false;
  startBtn.textContent = "📷 Open Camera";

  hideEl("captureBtn");

  updateSelfieStatus(false);
  updateChecklistAndButton();
}

/**
 * Simulated facial recognition — just waits 2 seconds then "passes".
 */
function runFaceRecognitionSim() {
  const statusEl = $("faceRecognitionStatus");
  const textEl   = $("faceRecognitionText");

  showEl("faceRecognitionStatus");
  textEl.textContent = "Analyzing face…";

  const steps = [
    { delay: 600,  msg: "Detecting facial landmarks…" },
    { delay: 1200, msg: "Verifying identity…" },
    { delay: 1900, msg: "✅ Face recognized!" },
  ];

  steps.forEach(s => {
    setTimeout(() => {
      textEl.textContent = s.msg;
      if (s.msg.includes("✅")) {
        updateSelfieStatus(true);
        updateChecklistAndButton();
        showToast("✅ Selfie captured and face recognized!", "success");
      }
    }, s.delay);
  });
}

function updateSelfieStatus(done) {
  const el = $("selfieStatus");
  if (!el) return;
  if (done) { el.textContent = "✅ Done"; el.className = "card-status done"; }
  else { el.textContent = "⬜ Pending"; el.className = "card-status"; }
}

/**
 * Handle camera permission errors with helpful messages.
 */
function handleCameraError(err) {
  let msg = "Could not access camera.";
  if (err.name === "NotAllowedError")  msg = "Camera permission denied. Please allow camera access in your browser settings, then try again.";
  if (err.name === "NotFoundError")    msg = "No camera device found on this device.";
  if (err.name === "NotReadableError") msg = "Camera is in use by another application. Close other apps and try again.";
  if (err.name === "OverconstrainedError") msg = "Camera constraints not supported. Trying default camera…";

  showAlert("checkinAlert", msg, "error");
  showToast(msg, "error", 5000);

  // Fallback: try without constraints
  if (err.name === "OverconstrainedError") {
    navigator.mediaDevices.getUserMedia({ video: true })
      .then(stream => {
        state.cameraStream = stream;
        $("cameraFeed").srcObject = stream;
        showEl("cameraContainer");
        $("captureBtn").classList.remove("hidden");
      })
      .catch(() => showAlert("checkinAlert", "Camera unavailable. Cannot capture selfie.", "error"));
  }
}

/* ==============================================================
   GPS / GEOLOCATION MODULE
============================================================== */

/**
 * Request the user's current GPS position.
 */
function getLocation() {
  const btn = $("getGpsBtn");
  if (!navigator.geolocation) {
    showAlert("checkinAlert", "Geolocation is not supported by your browser.", "error");
    return;
  }

  btn.disabled    = true;
  btn.textContent = "⏳ Getting location…";

  // Clear any previous result
  hideEl("gpsResult");
  hideEl("geofenceResult");
  $("gpsDisplay").innerHTML = `
    <div class="gps-placeholder">
      <div class="gps-icon-big" style="animation: pulse 1s infinite">🛰️</div>
      <p>Acquiring GPS signal…</p>
    </div>`;

  const options = {
    enableHighAccuracy: true,
    timeout:            12000,
    maximumAge:         0,
  };

  navigator.geolocation.getCurrentPosition(
    onLocationSuccess,
    onLocationError,
    options
  );
}

function onLocationSuccess(position) {
  const { latitude, longitude, accuracy } = position.coords;

  state.gpsLat      = latitude;
  state.gpsLng      = longitude;
  state.gpsAccuracy = accuracy;

  // Display coordinates
  setText("latDisplay", latitude.toFixed(6));
  setText("lngDisplay", longitude.toFixed(6));
  setText("accDisplay", `±${Math.round(accuracy)}m`);

  $("gpsDisplay").innerHTML = `
    <div class="gps-placeholder" style="color: var(--c-success)">
      <div class="gps-icon-big">✅</div>
      <p>Location acquired successfully!</p>
    </div>`;
  showEl("gpsResult");

  // Geo-fence check
  checkGeoFence(latitude, longitude);

  // Update btn
  const btn = $("getGpsBtn");
  btn.disabled    = false;
  btn.textContent = "🔄 Refresh Location";

  updateGpsStatus(true);
  updateChecklistAndButton();

  showToast(`📍 Location: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`, "success");
}

function onLocationError(err) {
  const btn = $("getGpsBtn");
  btn.disabled    = false;
  btn.textContent = "📍 Get My Location";

  let msg = "Unable to get your location.";
  if (err.code === err.PERMISSION_DENIED)    msg = "Location permission denied. Please enable location access in your browser settings.";
  if (err.code === err.POSITION_UNAVAILABLE) msg = "Location information is unavailable. Make sure GPS is enabled.";
  if (err.code === err.TIMEOUT)              msg = "Location request timed out. Please try again.";

  $("gpsDisplay").innerHTML = `
    <div class="gps-placeholder" style="color: var(--c-danger)">
      <div class="gps-icon-big">❌</div>
      <p>${msg}</p>
    </div>`;

  showAlert("checkinAlert", msg, "error");
  showToast(msg, "error", 5000);
  updateGpsStatus(false, true);
}

/**
 * Calculate distance between two coordinates using Haversine formula.
 * Returns distance in metres.
 */
function haversineDistance(lat1, lng1, lat2, lng2) {
  const R    = 6371000; // Earth radius in metres
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLng = (lng2 - lng1) * (Math.PI / 180);
  const a    = Math.sin(dLat / 2) ** 2 +
               Math.cos(lat1 * Math.PI / 180) *
               Math.cos(lat2 * Math.PI / 180) *
               Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Check if user is within the allowed geo-fence radius.
 */
function checkGeoFence(lat, lng) {
  const distance = haversineDistance(lat, lng, CONFIG.CSPC_LAT, CONFIG.CSPC_LNG);
  const inside   = CONFIG.DEMO_MODE || distance <= CONFIG.ALLOWED_RADIUS_METERS;

  state.insideFence = inside;

  const resultEl = $("geofenceResult");
  resultEl.classList.remove("hidden", "inside", "outside");

  if (inside) {
    resultEl.className = "geofence-result inside";
    resultEl.innerHTML = CONFIG.DEMO_MODE
      ? `✅ Demo Mode: Geo-fence bypassed (${Math.round(distance)}m from CSPC campus)`
      : `✅ You are inside the allowed campus area (${Math.round(distance)}m from center)`;
  } else {
    resultEl.className = "geofence-result outside";
    resultEl.innerHTML = `❌ You are outside the allowed area — ${Math.round(distance)}m from CSPC campus. Move closer to check in. (Radius: ${CONFIG.ALLOWED_RADIUS_METERS}m)`;
  }

  // Update step 2 status
  const gpsStatus = $("gpsStatus");
  if (gpsStatus) {
    gpsStatus.textContent = inside ? "✅ Inside fence" : "❌ Outside fence";
    gpsStatus.className   = inside ? "card-status done" : "card-status error";
  }
}

function updateGpsStatus(done, error = false) {
  const el = $("gpsStatus");
  if (!el) return;
  if (done)  { el.textContent = "✅ Done"; el.className = "card-status done"; }
  else if (error) { el.textContent = "❌ Failed"; el.className = "card-status error"; }
  else { el.textContent = "⬜ Pending"; el.className = "card-status"; }
}

/* ==============================================================
   CHECKLIST & SUBMIT BUTTON STATE
   Runs after each step to update the visual checklist
   and enable/disable the "Record Attendance" button.
============================================================== */
function updateChecklistAndButton() {
  const hasSelfie = !!state.selfieBase64;
  const hasGps    = state.gpsLat !== null;
  const inFence   = state.insideFence;

  // Check items
  setCheckItem("chkSelfie", hasSelfie);
  setCheckItem("chkGps",    hasGps);
  setCheckItem("chkFence",  inFence);

  // Steps indicator
  if (hasSelfie)        markStepDone("step1");
  if (hasGps)           markStepDone("step2");
  if (hasSelfie && hasGps && inFence) markStepDone("step3");

  // Enable submit button only when all conditions met
  const btn    = $("checkInBtn");
  const allOk  = hasSelfie && hasGps && inFence;
  if (btn) btn.disabled = !allOk;

  // Hide any lingering alert if all OK
  if (allOk) hideAlert("checkinAlert");
}

function setCheckItem(id, done) {
  const el  = $(id);
  if (!el) return;
  const icon = el.querySelector(".chk-icon");
  if (done) {
    icon.textContent = "✅";
    el.classList.add("done");
  } else {
    icon.textContent = "⬜";
    el.classList.remove("done");
  }
}

function markStepDone(stepId) {
  const step = $(stepId);
  if (step) { step.classList.add("done"); step.classList.remove("active"); }
  // Activate next step
  const stepNum = parseInt(stepId.replace("step", ""), 10);
  const nextStep = $(`step${stepNum + 1}`);
  if (nextStep && !nextStep.classList.contains("done")) nextStep.classList.add("active");
}

/* ==============================================================
   CHECK-IN SUBMISSION
   Final step: saves the attendance record to localStorage.
============================================================== */
function submitCheckIn() {
  // Guard conditions
  if (!state.selfieBase64) {
    showAlert("checkinAlert", "Please capture your selfie first.", "error"); return;
  }
  if (!state.gpsLat) {
    showAlert("checkinAlert", "Please get your GPS location first.", "error"); return;
  }
  if (!state.insideFence) {
    showAlert("checkinAlert", "You are outside the allowed area. Move closer to campus.", "error"); return;
  }

  const btn = $("checkInBtn");
  btn.disabled    = true;
  btn.innerHTML   = "<span>⏳ Recording…</span>";

  setTimeout(() => {
    const session = Auth.current();
    const record  = {
      id:        `rec_${Date.now()}`,
      timestamp: new Date().toISOString(),
      email:     session ? session.email : "unknown",
      lat:       state.gpsLat,
      lng:       state.gpsLng,
      accuracy:  state.gpsAccuracy,
      selfie:    state.selfieBase64,
      method:    "geo-tag",
      device:    navigator.userAgent.substring(0, 60),
    };

    const saved = Records.add(record);

    if (saved) {
      // Show success overlay
      const date = new Date(record.timestamp);
      setText("successTime", date.toLocaleString("en-PH", { dateStyle: "full", timeStyle: "medium" }));
      setText("successLoc", `📍 ${record.lat.toFixed(6)}, ${record.lng.toFixed(6)}`);
      showEl("successOverlay");

      showToast("Attendance recorded! ✅", "success");
      markStepDone("step4");
      resetCheckInState();
    } else {
      showAlert("checkinAlert", "Failed to save attendance. Storage may be full.", "error");
      btn.disabled  = false;
      btn.innerHTML = "<span class='btn-text'>🎯 Record Attendance</span>";
    }
  }, 1500);
}

function closeSuccess() {
  hideEl("successOverlay");
  switchTab(null, "dashPage");
}

/**
 * Reset check-in state for next use.
 */
function resetCheckInState() {
  state.selfieBase64 = null;
  state.gpsLat       = null;
  state.gpsLng       = null;
  state.gpsAccuracy  = null;
  state.insideFence  = false;
  stopCamera();

  // Reset UI elements
  const selfieStatus = $("selfieStatus");
  if (selfieStatus) { selfieStatus.textContent = "⬜ Pending"; selfieStatus.className = "card-status"; }

  const gpsStatus = $("gpsStatus");
  if (gpsStatus) { gpsStatus.textContent = "⬜ Pending"; gpsStatus.className = "card-status"; }

  hideEl("selfiePreviewWrap");
  hideEl("faceRecognitionStatus");
  showEl("cameraContainer");
  hideEl("gpsResult");
  hideEl("geofenceResult");
  hideEl("captureBtn");
  hideEl("retakeBtn");

  const startBtn = $("startCameraBtn");
  if (startBtn) {
    startBtn.classList.remove("hidden");
    startBtn.disabled    = false;
    startBtn.textContent = "📷 Open Camera";
  }

  const getGpsBtn = $("getGpsBtn");
  if (getGpsBtn) {
    getGpsBtn.disabled    = false;
    getGpsBtn.textContent = "📍 Get My Location";
  }

  const checkInBtn = $("checkInBtn");
  if (checkInBtn) {
    checkInBtn.disabled   = true;
    checkInBtn.innerHTML  = "<span class='btn-text'>🎯 Record Attendance</span>";
  }

  // Reset GPS display
  const gpsDisplay = $("gpsDisplay");
  if (gpsDisplay) {
    gpsDisplay.innerHTML = `
      <div class="gps-placeholder">
        <div class="gps-icon-big">🛰️</div>
        <p>Tap the button below to get your location</p>
      </div>`;
  }

  // Reset checklist
  setCheckItem("chkSelfie", false);
  setCheckItem("chkGps",    false);
  setCheckItem("chkFence",  false);

  // Reset steps
  ["step1","step2","step3","step4"].forEach((s, i) => {
    const el = $(s);
    if (el) { el.classList.remove("done"); el.classList.toggle("active", i === 0); }
  });
  document.querySelectorAll(".step-line").forEach(l => l.classList.remove("done"));

  hideAlert("checkinAlert");
}

/* ==============================================================
   HISTORY PAGE
   Renders the list of past attendance records.
============================================================== */
function renderHistory() {
  const records   = Records.all();
  const listEl    = $("historyList");
  const emptyEl   = $("historyEmpty");

  if (!listEl) return;
  listEl.innerHTML = "";

  if (records.length === 0) {
    showEl("historyEmpty");
    hideEl("historyList");
    return;
  }

  hideEl("historyEmpty");
  showEl("historyList");

  records.forEach((rec, idx) => {
    const date = new Date(rec.timestamp);
    const item = document.createElement("div");
    item.className = "history-item";

    const selfieHtml = rec.selfie
      ? `<img class="history-selfie" src="${rec.selfie}" alt="Selfie #${idx + 1}" />`
      : `<div class="history-selfie-placeholder">🙂</div>`;

    item.innerHTML = `
      ${selfieHtml}
      <div class="history-info">
        <div class="history-num">Record #${records.length - idx}</div>
        <div class="history-time">
          ${date.toLocaleString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" })}
        </div>
        <div class="history-coords">
          📍 ${rec.lat ? rec.lat.toFixed(5) : "N/A"}, ${rec.lng ? rec.lng.toFixed(5) : "N/A"}
          ${rec.accuracy ? `<span style="color:var(--c-muted)">±${Math.round(rec.accuracy)}m</span>` : ""}
        </div>
        <div class="history-tag">✅ Geo-Tagged</div>
      </div>
    `;
    listEl.appendChild(item);
  });
}

function clearHistory() {
  if (!confirm("Are you sure you want to delete all attendance records? This cannot be undone.")) return;
  Records.clear();
  renderHistory();
  showToast("All attendance records cleared.", "warn");
  refreshDashboard();
}

/* ==============================================================
   ANALYTICS PAGE
   Calculates and renders basic attendance stats.
============================================================== */
function renderAnalytics() {
  const records = Records.all();

  // ---- Summary stats ----
  setText("statTotal", records.length);

  // This month count
  const now = new Date();
  const thisMonth = records.filter(r => {
    const d = new Date(r.timestamp);
    return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
  }).length;
  setText("statThisMonth", thisMonth);

  // Last check-in
  if (records.length > 0) {
    const d = new Date(records[0].timestamp);
    setText("statLastTime", d.toLocaleTimeString("en-PH", { hour: "2-digit", minute: "2-digit" }));
  } else {
    setText("statLastTime", "—");
  }

  // Average latitude
  if (records.length > 0) {
    const avgLat = records.reduce((s, r) => s + (r.lat || 0), 0) / records.length;
    setText("statAvgLat", avgLat.toFixed(4));
  } else {
    setText("statAvgLat", "—");
  }

  // ---- Bar chart (last 7 days) ----
  renderBarChart(records);

  // ---- Recent activity ----
  renderRecentActivity(records);
}

function renderBarChart(records) {
  const chartEl = $("barChart");
  if (!chartEl) return;

  if (records.length === 0) {
    chartEl.innerHTML = `<div class="no-data-chart">No data yet. Start checking in!</div>`;
    return;
  }

  // Build a map of date → count for the last 7 days
  const days = [];
  const now  = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    days.push({
      label: d.toLocaleDateString("en-PH", { weekday: "short" }),
      date:  d.toDateString(),
      count: 0,
    });
  }

  records.forEach(rec => {
    const recDate = new Date(rec.timestamp).toDateString();
    const day     = days.find(d => d.date === recDate);
    if (day) day.count++;
  });

  const maxCount = Math.max(...days.map(d => d.count), 1);

  chartEl.innerHTML = days.map(day => `
    <div class="bar-wrap">
      <div class="bar-val">${day.count || ""}</div>
      <div class="bar-fill" style="height: ${Math.max((day.count / maxCount) * 100, day.count > 0 ? 8 : 0)}px"></div>
      <div class="bar-day">${day.label}</div>
    </div>
  `).join("");
}

function renderRecentActivity(records) {
  const el = $("recentActivity");
  if (!el) return;

  if (records.length === 0) {
    el.innerHTML = `<p class="no-data-text">No activity recorded.</p>`;
    return;
  }

  const recent = records.slice(0, 5);
  el.innerHTML = recent.map(rec => {
    const d = new Date(rec.timestamp);
    return `
      <div class="recent-item">
        <div class="recent-dot"></div>
        <div class="recent-info">
          <strong>${d.toLocaleString("en-PH", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</strong>
          <small>📍 ${rec.lat ? rec.lat.toFixed(4) : "N/A"}, ${rec.lng ? rec.lng.toFixed(4) : "N/A"} — Geo-Tagged ✅</small>
        </div>
      </div>
    `;
  }).join("");
}

/* ==============================================================
   KEYBOARD SHORTCUTS
   Enter key on login form submits login.
============================================================== */
document.addEventListener("DOMContentLoaded", () => {
  // Allow Enter key to submit login
  ["loginEmail", "loginPassword"].forEach(id => {
    const el = $(id);
    if (el) el.addEventListener("keydown", e => { if (e.key === "Enter") handleLogin(); });
  });

  // Start the app!
  initApp();
});

/* ==============================================================
   DEMO SEED DATA (optional)
   Uncomment the block below to pre-populate some attendance records
   for easier testing of the History and Analytics pages.
============================================================== */
/*
function seedDemoData() {
  if (Records.all().length > 0) return; // already seeded
  const base = Date.now();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(base - i * 86400000 - Math.random() * 3600000);
    Records.add({
      id:        `demo_${i}`,
      timestamp: d.toISOString(),
      email:     "demo@cspc.edu.ph",
      lat:       CONFIG.CSPC_LAT + (Math.random() - 0.5) * 0.002,
      lng:       CONFIG.CSPC_LNG + (Math.random() - 0.5) * 0.002,
      accuracy:  Math.round(5 + Math.random() * 20),
      selfie:    null,
      method:    "geo-tag",
    });
  }
}
// Uncomment to seed: document.addEventListener("DOMContentLoaded", seedDemoData);
*/
