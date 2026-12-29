/* =========================================================
   Smart Recycling Station — Firebase Auth & Firestore Layer
   Runtime web config is supplied by the user (never hardcoded
   credentials in repo). Handles Email/Password auth, role/status
   verification from users/{uid}, settings/station, and alerts/{id}.
   ========================================================= */

(function () {
  "use strict";

  window.SRS = window.SRS || {};

  const CONFIG_STORAGE_KEY = "srs_firebase_app_config";
  const REQUIRED_KEYS = ["apiKey", "authDomain", "projectId", "appId"];
  const ALLOWED_CONFIG_KEYS = [
    "apiKey",
    "authDomain",
    "projectId",
    "storageBucket",
    "messagingSenderId",
    "appId",
    "measurementId"
  ];

  let primaryApp = null;
  let auth = null;
  let db = null;
  let activeConfig = null;
  let configSource = "none"; // "manual" | "hosting" | "none"
  let authUnsubscribe = null;

  function computeInitials(name, email) {
    const source = (name || email || "U").trim();
    const parts = source.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return source.slice(0, 2).toUpperCase();
  }

  function parseFirebaseConfigInput(rawInput) {
    let parsed = rawInput;
    if (typeof rawInput === "string") {
      const text = rawInput.trim();
      if (!text) {
        throw new Error("Firebase configuration cannot be empty.");
      }

      // Support pasting a full JS snippet: const firebaseConfig = { ... };
      const braceStart = text.indexOf("{");
      const braceEnd = text.lastIndexOf("}");
      const jsonCandidate = braceStart !== -1 && braceEnd > braceStart
        ? text.slice(braceStart, braceEnd + 1)
        : text;

      try {
        parsed = JSON.parse(jsonCandidate);
      } catch (_jsonErr) {
        // Fallback for JS object literal pasted from Firebase Console (unquoted keys)
        const extracted = {};
        ALLOWED_CONFIG_KEYS.forEach((key) => {
          const re = new RegExp(`["']?${key}["']?\\s*:\\s*["']([^"']+)["']`);
          const m = jsonCandidate.match(re);
          if (m && m[1]) {
            extracted[key] = m[1].trim();
          }
        });
        parsed = extracted;
      }
    }

    if (!parsed || typeof parsed !== "object") {
      throw new Error("Invalid Firebase configuration format.");
    }

    const normalized = {};
    ALLOWED_CONFIG_KEYS.forEach((key) => {
      if (typeof parsed[key] === "string" && parsed[key].trim()) {
        normalized[key] = parsed[key].trim();
      }
    });

    const missing = REQUIRED_KEYS.filter((k) => !normalized[k]);
    if (missing.length > 0) {
      throw new Error("Missing required Firebase fields: " + missing.join(", "));
    }

    return normalized;
  }

  function getStoredConfig() {
    if (window.SRS_FIREBASE_CONFIG && typeof window.SRS_FIREBASE_CONFIG === "object") {
      try {
        return parseFirebaseConfigInput(window.SRS_FIREBASE_CONFIG);
      } catch (_err) {
        // Ignore invalid global override
      }
    }

    try {
      const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
      if (!raw) return null;
      return parseFirebaseConfigInput(raw);
    } catch (_err) {
      return null;
    }
  }

  function saveConfig(rawInput) {
    const normalized = parseFirebaseConfigInput(rawInput);
    try {
      window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(normalized));
    } catch (_err) {
      // Continue with in-memory config even if storage is unavailable
    }
    return normalized;
  }

  function clearConfig() {
    try {
      window.localStorage.removeItem(CONFIG_STORAGE_KEY);
    } catch (_err) {
      // Ignore storage errors
    }
    activeConfig = null;
  }

  function isSdkLoaded() {
    return (
      typeof window.firebase !== "undefined" &&
      typeof window.firebase.auth === "function" &&
      typeof window.firebase.firestore === "function"
    );
  }

  function sameConfig(a, b) {
    if (!a || !b) return false;
    return a.apiKey === b.apiKey && a.projectId === b.projectId && a.appId === b.appId;
  }

  function isFirebaseHostingHost() {
    const loc = window.location;
    if (!loc || loc.protocol === "file:") return false;
    const host = String(loc.hostname || "").toLowerCase();
    const port = String(loc.port || "");
    return (
      host.endsWith(".web.app") ||
      host.endsWith(".firebaseapp.com") ||
      ((host === "localhost" || host === "127.0.0.1") && port === "5000") ||
      Boolean(window.SRS_USE_HOSTING_INIT)
    );
  }

  async function fetchHostingConfig() {
    if (typeof window.fetch !== "function" || !isFirebaseHostingHost()) {
      return null;
    }
    try {
      const response = await window.fetch("/__/firebase/init.json", { cache: "no-store" });
      if (!response.ok) return null;
      const json = await response.json();
      return parseFirebaseConfigInput(json);
    } catch (_err) {
      return null;
    }
  }

  async function init(configOverride) {
    if (!isSdkLoaded()) {
      configSource = "none";
      return {
        configured: false,
        ready: false,
        source: "none",
        error: "Firebase SDK scripts did not load. Check internet connection or preview offline sample telemetry."
      };
    }

    let cfg = null;
    let detectedSource = "none";
    try {
      if (configOverride) {
        cfg = parseFirebaseConfigInput(configOverride);
        detectedSource = "manual";
      } else {
        const stored = getStoredConfig();
        if (stored) {
          cfg = stored;
          detectedSource = "manual";
        } else {
          const hostingCfg = await fetchHostingConfig();
          if (hostingCfg) {
            cfg = hostingCfg;
            detectedSource = "hosting";
          }
        }
      }
    } catch (err) {
      configSource = "none";
      return { configured: false, ready: false, source: "none", error: err.message };
    }

    if (!cfg) {
      const preInitialized = window.firebase.apps.find((a) => a.name === "[DEFAULT]");
      if (preInitialized && preInitialized.options && preInitialized.options.projectId) {
        primaryApp = preInitialized;
        auth = primaryApp.auth();
        db = primaryApp.firestore();
        activeConfig = preInitialized.options;
        configSource = "hosting";
        return { configured: true, ready: true, config: activeConfig, source: "hosting" };
      }
      configSource = "none";
      return { configured: false, ready: false, source: "none", error: null };
    }

    try {
      const existing = window.firebase.apps.find((a) => a.name === "[DEFAULT]");
      if (existing) {
        if (!sameConfig(existing.options, cfg)) {
          await existing.delete();
          primaryApp = window.firebase.initializeApp(cfg);
        } else {
          primaryApp = existing;
        }
      } else {
        primaryApp = window.firebase.initializeApp(cfg);
      }

      auth = primaryApp.auth();
      db = primaryApp.firestore();
      activeConfig = cfg;
      configSource = detectedSource;

      return { configured: true, ready: true, config: cfg, source: detectedSource };
    } catch (err) {
      configSource = "none";
      return {
        configured: true,
        ready: false,
        source: "none",
        error: err && err.message ? err.message : "Unable to initialize Firebase."
      };
    }
  }

  function isReady() {
    return Boolean(primaryApp && auth && db);
  }

  function getConfigSource() {
    return configSource;
  }

  function normalizeUserProfile(uid, data, fallbackEmail) {
    const rawRole = typeof data?.role === "string" ? data.role.trim().toLowerCase() : "";
    const rawStatus = typeof data?.status === "string" ? data.status.trim().toLowerCase() : "";
    const email = (data?.email || fallbackEmail || "").trim();
    const name = (data?.name || email.split("@")[0] || "Station User").trim();

    return {
      uid,
      name,
      email,
      role: rawRole === "admin" || rawRole === "staff" ? rawRole : "",
      status: rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "",
      department: data?.department || "UTHM Campus",
      initials: data?.initials || computeInitials(name, email),
      lastActive: data?.lastActive || "Active session"
    };
  }

  async function fetchUserProfile(uid, fallbackEmail) {
    if (!db || !uid) {
      throw new Error("Database connection is not initialized.");
    }

    const snap = await db.collection("users").doc(uid).get();
    if (!snap.exists) {
      return {
        ok: false,
        reason: "No user profile record found in Firestore (users/" + uid + "). Ask an Admin to create your user record."
      };
    }

    const profile = normalizeUserProfile(uid, snap.data(), fallbackEmail);
    if (profile.status !== "active") {
      return {
        ok: false,
        reason: "Your account is currently inactive. Contact an Admin to restore access."
      };
    }
    if (profile.role !== "admin" && profile.role !== "staff") {
      return {
        ok: false,
        reason: "Your account does not have a valid Admin or Staff role."
      };
    }

    return { ok: true, profile };
  }

  function subscribeCurrentUserProfile(uid, fallbackEmail, onInvalid, onValid) {
    if (!db || !uid) return () => {};
    return db.collection("users").doc(uid).onSnapshot(
      (snap) => {
        if (!snap.exists) {
          if (typeof onInvalid === "function") {
            onInvalid("Your user profile was removed from Firestore. Session terminated.");
          }
          return;
        }
        const profile = normalizeUserProfile(uid, snap.data(), fallbackEmail);
        if (profile.status !== "active") {
          if (typeof onInvalid === "function") {
            onInvalid("Your account has been set to inactive. Contact an Admin.");
          }
          return;
        }
        if (profile.role !== "admin" && profile.role !== "staff") {
          if (typeof onInvalid === "function") {
            onInvalid("Your account role is no longer valid. Session terminated.");
          }
          return;
        }
        if (typeof onValid === "function") {
          onValid(profile);
        }
      },
      (err) => {
        if (typeof onInvalid === "function") {
          const msg =
            err && err.code === "permission-denied"
              ? "Your access permissions were revoked. Session terminated."
              : "Account verification lost. Please sign in again.";
          onInvalid(msg);
        }
      }
    );
  }

  function observeAuthState(callback) {
    if (!auth) return () => {};
    if (typeof authUnsubscribe === "function") {
      authUnsubscribe();
      authUnsubscribe = null;
    }

    authUnsubscribe = auth.onAuthStateChanged(async (firebaseUser) => {
      if (!firebaseUser) {
        callback({ status: "unauthenticated", user: null, error: null });
        return;
      }

      try {
        const res = await fetchUserProfile(firebaseUser.uid, firebaseUser.email);
        if (!res.ok) {
          await auth.signOut();
          callback({ status: "unauthenticated", user: null, error: res.reason });
          return;
        }
        callback({ status: "authenticated", user: res.profile, error: null });
      } catch (err) {
        await auth.signOut();
        callback({
          status: "unauthenticated",
          user: null,
          error: err && err.message ? err.message : "Failed to verify user profile in Firestore."
        });
      }
    });

    return authUnsubscribe;
  }

  async function signIn(email, password) {
    if (!isReady()) {
      throw new Error("Firebase is not configured yet. Enter your Firebase Web App config first.");
    }
    const cleanEmail = String(email || "").trim();
    const cleanPass = String(password || "");
    if (!cleanEmail || !cleanPass) {
      throw new Error("Enter both email and password.");
    }

    const cred = await auth.signInWithEmailAndPassword(cleanEmail, cleanPass);
    const res = await fetchUserProfile(cred.user.uid, cred.user.email);
    if (!res.ok) {
      await auth.signOut();
      throw new Error(res.reason);
    }
    return res.profile;
  }

  async function signOut() {
    if (auth && auth.currentUser) {
      await auth.signOut();
    }
  }

  function subscribeSettings(onData, onError) {
    if (!db) return () => {};
    return db.collection("settings").doc("station").onSnapshot(
      (snap) => {
        if (!snap.exists) {
          onData(null);
          return;
        }
        const d = snap.data() || {};
        onData({
          stationName: d.stationName || d.name || "",
          location: d.location || "",
          controller: d.controller || "",
          sampleIntervalSec: Number(d.sampleIntervalSec) || 20,
          thingspeak: {
            channelId: d.thingspeak?.channelId ? String(d.thingspeak.channelId).trim() : "",
            readKey: d.thingspeak?.readKey ? String(d.thingspeak.readKey).trim() : ""
          },
          thresholds: {
            warningCount: Number(d.thresholds?.warningCount) || 6,
            criticalCount: Number(d.thresholds?.criticalCount) || 10
          }
        });
      },
      (err) => {
        if (typeof onError === "function") onError(err);
      }
    );
  }

  async function saveSettings(settingsPayload, actorProfile) {
    if (!db) throw new Error("Firestore is not initialized.");

    const warningCount = Math.round(Number(settingsPayload.warningCount));
    const criticalCount = Math.round(Number(settingsPayload.criticalCount));
    if (!Number.isFinite(warningCount) || warningCount < 1) {
      throw new Error("Warning item count must be at least 1.");
    }
    if (!Number.isFinite(criticalCount) || criticalCount <= warningCount) {
      throw new Error("Critical item count must be greater than the warning count.");
    }

    const payload = {
      stationName: String(settingsPayload.stationName || "").trim(),
      location: String(settingsPayload.location || "").trim(),
      sampleIntervalSec: Math.max(15, Math.min(300, Math.round(Number(settingsPayload.sampleIntervalSec) || 20))),
      thingspeak: {
        channelId: String(settingsPayload.channelId || "").trim(),
        readKey: String(settingsPayload.readKey || "").trim()
      },
      thresholds: {
        warningCount,
        criticalCount
      },
      updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
      updatedBy: actorProfile?.email || actorProfile?.name || "admin"
    };

    await db.collection("settings").doc("station").set(payload, { merge: true });
    return payload;
  }

  function toMillis(val) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (val && typeof val.toMillis === "function") return val.toMillis();
    if (val && typeof val.seconds === "number") return val.seconds * 1000;
    return 0;
  }

  function subscribeAlerts(onData, onError) {
    if (!db) return () => {};
    return db.collection("alerts").limit(200).onSnapshot(
      (snap) => {
        const list = snap.docs.map((doc) => {
          const d = doc.data() || {};
          const createdMs = toMillis(d.createdAtMs) || toMillis(d.createdAt);
          return {
            id: doc.id,
            source: "live",
            severity: d.severity === "critical" || d.severity === "warning" ? d.severity : "info",
            title: String(d.title || "Station Alert"),
            message: String(d.message || ""),
            binId: d.binId || "",
            binName: d.binName || "",
            cycleNumber: typeof d.cycleNumber === "number" ? d.cycleNumber : null,
            itemCount: typeof d.itemCount === "number" ? d.itemCount : null,
            threshold: typeof d.threshold === "number" ? d.threshold : null,
            timestamp: d.timestamp || (createdMs ? new Date(createdMs).toLocaleString("en-MY", {
              month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: true
            }) : "Live Sync"),
            createdAtMs: createdMs,
            acknowledged: Boolean(d.acknowledged),
            acknowledgedBy: d.acknowledgedBy || "",
            resolved: Boolean(d.resolved),
            resolvedBy: d.resolvedBy || ""
          };
        });

        list.sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
        onData(list);
      },
      (err) => {
        if (typeof onError === "function") onError(err);
      }
    );
  }

  async function createAlertIfAbsent(alertId, alertData, actorProfile) {
    if (!db || !alertId) return false;
    const ref = db.collection("alerts").doc(alertId);
    const existing = await ref.get();
    if (existing.exists) return false;

    await ref.set({
      severity: alertData.severity === "critical" || alertData.severity === "warning" ? alertData.severity : "info",
      title: String(alertData.title || "Threshold Exceeded"),
      message: String(alertData.message || ""),
      binId: String(alertData.binId || ""),
      binName: String(alertData.binName || ""),
      cycleNumber: typeof alertData.cycleNumber === "number" ? alertData.cycleNumber : 0,
      itemCount: typeof alertData.itemCount === "number" ? alertData.itemCount : 0,
      threshold: typeof alertData.threshold === "number" ? alertData.threshold : 0,
      timestamp: String(alertData.timestamp || ""),
      createdAtMs: Number(alertData.createdAtMs) || Date.now(),
      createdAt: window.firebase.firestore.FieldValue.serverTimestamp(),
      createdBy: actorProfile?.email || "station-sync",
      acknowledged: false,
      resolved: false
    });
    return true;
  }

  async function acknowledgeAlert(alertId, actorProfile) {
    if (!db || !alertId) throw new Error("Alert ID is missing.");
    const actor = actorProfile?.name || actorProfile?.email || "Staff";
    // Restricted to Staff-allowed update keys in Firestore Security Rules
    await db.collection("alerts").doc(alertId).update({
      acknowledged: true,
      acknowledgedBy: actor,
      acknowledgedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: window.firebase.firestore.FieldValue.serverTimestamp()
    });
  }

  async function resolveAlert(alertId, actorProfile) {
    if (!db || !alertId) throw new Error("Alert ID is missing.");
    const actor = actorProfile?.name || actorProfile?.email || "Staff";
    // Restricted to Staff-allowed update keys in Firestore Security Rules
    await db.collection("alerts").doc(alertId).update({
      acknowledged: true,
      resolved: true,
      resolvedBy: actor,
      resolvedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: window.firebase.firestore.FieldValue.serverTimestamp()
    });
  }

  async function deleteAlert(alertId) {
    if (!db || !alertId) throw new Error("Alert ID is missing.");
    await db.collection("alerts").doc(alertId).delete();
  }

  function subscribeUsers(onData, onError) {
    if (!db) return () => {};
    return db.collection("users").onSnapshot(
      (snap) => {
        const list = snap.docs.map((doc) => normalizeUserProfile(doc.id, doc.data(), ""));
        list.sort((a, b) => a.name.localeCompare(b.name));
        onData(list);
      },
      (err) => {
        if (typeof onError === "function") onError(err);
      }
    );
  }

  async function createUserAccount(userInput, adminProfile) {
    if (!db || !activeConfig) {
      throw new Error("Firebase must be initialized before creating users.");
    }

    const name = String(userInput.name || "").trim();
    const email = String(userInput.email || "").trim();
    const password = String(userInput.password || "");
    const role = userInput.role === "admin" ? "admin" : "staff";
    const status = userInput.status === "inactive" ? "inactive" : "active";

    if (!name) throw new Error("Full name is required.");
    if (!email || !email.includes("@")) throw new Error("Valid email address is required.");
    if (password.length < 6) throw new Error("Temporary password must be at least 6 characters.");

    let secondaryApp = window.firebase.apps.find((a) => a.name === "secondary");
    if (!secondaryApp) {
      secondaryApp = window.firebase.initializeApp(activeConfig, "secondary");
    }

    const secondaryAuth = secondaryApp.auth();
    const cred = await secondaryAuth.createUserWithEmailAndPassword(email, password);
    const newUid = cred.user.uid;

    try {
      await secondaryAuth.signOut();
    } catch (_err) {
      // Ignore secondary signOut cleanup errors
    }

    await db.collection("users").doc(newUid).set({
      name,
      email,
      role,
      status,
      department: String(userInput.department || "UTHM Campus").trim(),
      initials: computeInitials(name, email),
      lastActive: "Created just now",
      createdAt: window.firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: window.firebase.firestore.FieldValue.serverTimestamp(),
      createdBy: adminProfile?.email || "admin"
    });

    return { uid: newUid, name, email, role, status };
  }

  async function updateUserProfile(uid, updates) {
    if (!db || !uid) throw new Error("User ID is required.");
    const payload = {
      updatedAt: window.firebase.firestore.FieldValue.serverTimestamp()
    };

    if (updates.role === "admin" || updates.role === "staff") {
      payload.role = updates.role;
    }
    if (updates.status === "active" || updates.status === "inactive") {
      payload.status = updates.status;
    }
    if (typeof updates.name === "string" && updates.name.trim()) {
      payload.name = updates.name.trim();
      payload.initials = computeInitials(payload.name, updates.email || "");
    }

    await db.collection("users").doc(uid).update(payload);
  }


  function makeDateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  // Persist session boundaries and summaries so clearing ThingSpeak does not erase
  // previous sessions or today's accumulated totals.
  async function syncStationSession({ channelId, feeds, dailyHistory }) {
    if (!db) throw new Error("Firestore is not initialized.");
    const cleanChannelId = String(channelId || "").trim();
    if (!cleanChannelId) throw new Error("ThingSpeak Channel ID is required for session tracking.");
    const orderedFeeds = Array.isArray(feeds) ? [...feeds].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)) : [];
    if (!orderedFeeds.length) throw new Error("No ThingSpeak entries are available for session tracking.");

    const first = orderedFeeds[0];
    const latest = orderedFeeds[orderedFeeds.length - 1];
    const firstEntryId = Number(first.entry_id);
    const firstEntryAt = String(first.created_at || "");
    const now = Date.now();
    const countField = (feed, field) => Math.max(0, Math.round(Number.parseFloat(feed[field]) || 0));
    const totals = orderedFeeds.reduce((sum, feed) => {
      const general = countField(feed, "field1");
      const other = countField(feed, "field2");
      const metal = countField(feed, "field3");
      sum.general += general;
      sum.other += other;
      sum.metal += metal;
      sum.total += general + other + metal;
      sum.recyclable += metal + other;
      sum.batches += 1;
      return sum;
    }, { metal: 0, other: 0, general: 0, total: 0, recyclable: 0, batches: 0 });
    totals.recyclingRate = totals.total > 0 ? ((totals.recyclable / totals.total) * 100).toFixed(1) : "0";

    const stateRef = db.collection("stationState").doc(cleanChannelId);
    const sessionsRef = db.collection("stationSessions");
    const newSessionRef = sessionsRef.doc();
    let activeSessionId = "";

    await db.runTransaction(async (transaction) => {
      const stateSnap = await transaction.get(stateRef);
      const state = stateSnap.exists ? (stateSnap.data() || {}) : {};
      const oldFirstId = Number(state.firstEntryId);
      const oldLastId = Number(state.lastEntryId);
      const oldLastAtMs = Date.parse(state.lastEntryAt || "");
      const newFirstAtMs = Date.parse(firstEntryAt);
      const entrySequenceMovedBack =
        Number.isFinite(firstEntryId) &&
        Number.isFinite(oldLastId) &&
        firstEntryId < oldLastId;
      const channelWindowMovedForward =
        Number.isFinite(oldLastAtMs) &&
        Number.isFinite(newFirstAtMs) &&
        newFirstAtMs > oldLastAtMs;
      const firstEntryWasReplaced =
        Number.isFinite(firstEntryId) &&
        Number.isFinite(oldFirstId) &&
        firstEntryId === oldFirstId &&
        state.firstEntryAt &&
        state.firstEntryAt !== firstEntryAt;
      // A channel clear may keep ThingSpeak entry IDs increasing. Detect it when
      // the new earliest retained feed is newer than the previous session's last feed.
      const resetDetected = Boolean(
        state.currentSessionId &&
        (entrySequenceMovedBack || channelWindowMovedForward || firstEntryWasReplaced)
      );
      const currentId = state.currentSessionId || "";
      const oldSessionRef = currentId ? sessionsRef.doc(currentId) : null;
      let oldSessionSnap = null;
      let currentSessionSnap = null;

      if (resetDetected && oldSessionRef) {
        oldSessionSnap = await transaction.get(oldSessionRef);
      } else if (currentId && oldSessionRef) {
        currentSessionSnap = await transaction.get(oldSessionRef);
      }

      if (resetDetected || !currentId || (currentSessionSnap && !currentSessionSnap.exists)) {
        if (resetDetected && oldSessionSnap && oldSessionSnap.exists) {
          transaction.set(oldSessionRef, {
            status: "completed",
            endedAtMs: Number(state.lastSeenAtMs) || now,
            updatedAtMs: now
          }, { merge: true });
        }
        activeSessionId = newSessionRef.id;
        transaction.set(newSessionRef, {
          channelId: cleanChannelId,
          status: "active",
          startAtMs: Date.parse(firstEntryAt) || now,
          endAtMs: Date.parse(latest.created_at) || now,
          firstEntryId: first.entry_id,
          firstEntryAt,
          lastEntryId: latest.entry_id,
          lastEntryAt: latest.created_at,
          totals,
          dailyHistory: Array.isArray(dailyHistory) ? dailyHistory : [],
          updatedAtMs: now
        });
      } else {
        activeSessionId = currentId;
        transaction.set(oldSessionRef, {
          channelId: cleanChannelId,
          status: "active",
          endAtMs: Date.parse(latest.created_at) || now,
          lastEntryId: latest.entry_id,
          lastEntryAt: latest.created_at,
          totals,
          dailyHistory: Array.isArray(dailyHistory) ? dailyHistory : [],
          updatedAtMs: now
        }, { merge: true });
      }

      transaction.set(stateRef, {
        channelId: cleanChannelId,
        currentSessionId: activeSessionId,
        firstEntryId: first.entry_id,
        firstEntryAt,
        lastEntryId: latest.entry_id,
        lastEntryAt: latest.created_at,
        lastSeenAtMs: now,
        updatedAtMs: now
      }, { merge: true });
    });

    const sessionSnapshot = await sessionsRef.where("channelId", "==", cleanChannelId).get();
    const sessions = sessionSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    sessions.sort((a, b) => Number(b.startAtMs || 0) - Number(a.startAtMs || 0));
    const currentSession = sessions.find((session) => session.id === activeSessionId) || null;

    const dailyMap = new Map();
    sessions.forEach((session) => {
      (Array.isArray(session.dailyHistory) ? session.dailyHistory : []).forEach((day) => {
        if (!day || !day.dateKey) return;
        const entry = dailyMap.get(day.dateKey) || {
          dateKey: day.dateKey, dateLabel: day.dateLabel || day.dateKey,
          metal: 0, other: 0, general: 0, total: 0, recyclable: 0, batches: 0
        };
        entry.metal += Number(day.metal) || 0;
        entry.other += Number(day.other) || 0;
        entry.general += Number(day.general) || 0;
        entry.total += Number(day.total) || 0;
        entry.recyclable += Number(day.recyclable) || 0;
        entry.batches += Number(day.batches) || 0;
        dailyMap.set(day.dateKey, entry);
      });
    });
    const combinedDailyHistory = Array.from(dailyMap.values())
      .map((day) => ({ ...day, recyclingRate: day.total > 0 ? ((day.recyclable / day.total) * 100).toFixed(1) : "0" }))
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    const todayKey = makeDateKey(new Date());
    const dailyTotals = combinedDailyHistory.find((day) => day.dateKey === todayKey) || {
      dateKey: todayKey, dateLabel: new Date().toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }),
      metal: 0, other: 0, general: 0, total: 0, recyclable: 0, batches: 0, recyclingRate: "0"
    };

    return {
      currentSession,
      sessionTotals: currentSession?.totals || totals,
      sessionHistory: sessions,
      dailyTotals,
      dailyHistory: combinedDailyHistory
    };
  }

  window.SRS.firebase = {
    CONFIG_STORAGE_KEY,
    parseFirebaseConfigInput,
    getStoredConfig,
    saveConfig,
    clearConfig,
    isSdkLoaded,
    isReady,
    getConfigSource,
    init,
    observeAuthState,
    subscribeCurrentUserProfile,
    signIn,
    signOut,
    subscribeSettings,
    saveSettings,
    subscribeAlerts,
    createAlertIfAbsent,
    acknowledgeAlert,
    resolveAlert,
    deleteAlert,
    subscribeUsers,
    createUserAccount,
    updateUserProfile,
    syncStationSession
  };
})();
