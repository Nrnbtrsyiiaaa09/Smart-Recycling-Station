(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});

  const AUTO_REFRESH_INTERVAL_MS = 20000; // Dashboard checks ThingSpeak every 20s; firmware uploads a batch every 120s.
  const ADMIN_SECTIONS = new Set(["user-management", "settings"]);
  let autoRefreshTimerId = null;
  let isRequestInFlight = false;
  let unsubscribeSettings = null;
  let unsubscribeAlerts = null;
  let unsubscribeUsers = null;
  let unsubscribeCurrentUser = null;
  let isTerminatingSession = false;
  let pendingAuthError = null;
  let lastSyncedChannelKey = "";
  let lastTsData = null;

  const SECTION_META = {
    overview: {
      title: "Overview",
      subtitle: "Smart Recycling Station · UTHM Campus (BIW33803 · SDG 11.6)"
    },
    "bin-monitoring": {
      title: "Bin Monitoring",
      subtitle: "3 Waste Compartments · 3x FC-51 IR & 1x M18 Inductive Sensor"
    },
    analytics: {
      title: "Analytics",
      subtitle: "Waste Composition, Peak Disposal Hours & Diversion Performance"
    },
    alerts: {
      title: "Alerts",
      subtitle: "Live Threshold Alerts, Sensor Diagnostics & Audit Log"
    },
    "user-management": {
      title: "User Management",
      subtitle: "Admin & Staff Directory (Firebase Auth & Firestore)"
    },
    settings: {
      title: "Settings",
      subtitle: "WeMos D1 R2 ESP8266 Node, ThingSpeak & Item Thresholds"
    }
  };

  function showToast(message) {
    const container = document.getElementById("toast-container");
    if (!container) return;

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 3200);
  }

  function updateAlertBadge() {
    const badge = document.getElementById("nav-alert-badge");
    if (!badge) return;
    const alerts = SRS.getVisibleAlerts();
    const activeCount = alerts.filter((a) => !a.resolved).length;
    badge.textContent = String(activeCount);
    badge.style.display = activeCount > 0 ? "inline-flex" : "none";
  }

  function isAuthenticated() {
    return SRS.state.auth.status === "authenticated";
  }

  function isAdmin() {
    return isAuthenticated() && SRS.state.auth.user?.role === "admin";
  }

  function isStaffRestrictedSection(sectionId) {
    return isAuthenticated() && !isAdmin() && ADMIN_SECTIONS.has(sectionId);
  }

  function clearFirestoreListeners() {
    if (typeof unsubscribeCurrentUser === "function") {
      unsubscribeCurrentUser();
      unsubscribeCurrentUser = null;
    }
    if (typeof unsubscribeSettings === "function") {
      unsubscribeSettings();
      unsubscribeSettings = null;
    }
    if (typeof unsubscribeAlerts === "function") {
      unsubscribeAlerts();
      unsubscribeAlerts = null;
    }
    if (typeof unsubscribeUsers === "function") {
      unsubscribeUsers();
      unsubscribeUsers = null;
    }
  }

  function clearRenderedAppDom() {
    const mainEl = document.getElementById("main-content");
    if (mainEl) mainEl.innerHTML = "";
    closeModal();
    closeSidebar();
  }

  async function terminateSessionImmediately(reason) {
    if (isTerminatingSession) return;
    isTerminatingSession = true;
    const message = reason || "Your session is no longer valid. Please sign in again.";
    pendingAuthError = message;

    clearFirestoreListeners();
    stopAutoRefresh();
    lastSyncedChannelKey = "";
    lastTsData = null;

    SRS.setLiveAlerts([]);
    SRS.restoreSampleData("sample", null);
    SRS.restoreSampleUsers();
    if (typeof SRS.clearSensitiveStationConfig === "function") {
      SRS.clearSensitiveStationConfig();
    }
    clearRenderedAppDom();

    SRS.state.auth = {
      status: "unauthenticated",
      user: null,
      firebaseConfigured: Boolean(SRS.firebase && SRS.firebase.isReady()),
      error: message
    };
    updateAuthChrome();

    try {
      if (SRS.firebase) {
        await SRS.firebase.signOut();
      }
    } catch (_err) {
      // Auth state already reset to unauthenticated UI
    } finally {
      isTerminatingSession = false;
    }
  }

  function updateAuthChrome() {
    const { auth } = SRS.state;
    const authGate = document.getElementById("auth-gate");
    const appShell = document.getElementById("app-shell");
    const checkingBox = document.getElementById("auth-checking-box");
    const loginForm = document.getElementById("login-form");
    const errorBox = document.getElementById("auth-error-box");
    const configBadge = document.getElementById("firebase-config-status");
    const userNameEl = document.getElementById("sidebar-user-name");
    const userEmailEl = document.getElementById("sidebar-user-email");
    const userRoleEl = document.getElementById("sidebar-user-role");
    const signOutBtn = document.getElementById("sign-out-btn");

    const showApp = auth.status === "authenticated" || auth.status === "sample_preview";
    if (authGate) authGate.classList.toggle("hidden", showApp);
    if (appShell) appShell.classList.toggle("hidden", !showApp);

    if (checkingBox) checkingBox.classList.toggle("hidden", auth.status !== "checking");
    if (loginForm) loginForm.classList.toggle("hidden", auth.status === "checking");

    if (errorBox) {
      if (auth.error) {
        errorBox.textContent = auth.error;
        errorBox.classList.remove("hidden");
      } else {
        errorBox.textContent = "";
        errorBox.classList.add("hidden");
      }
    }

    if (configBadge) {
      const configSection = document.getElementById("auth-config-section");
      const toggleConfigBtn = document.getElementById("toggle-firebase-config-btn");
      const configForm = document.getElementById("firebase-config-form");
      const ready = Boolean(SRS.firebase && SRS.firebase.isReady());
      const src = ready && SRS.firebase.getConfigSource ? SRS.firebase.getConfigSource() : "none";
      const isHosting = ready && src === "hosting";

      configBadge.textContent = ready
        ? (isHosting ? "Firebase Ready (Hosting)" : "Firebase Ready")
        : "Firebase Config Required";
      configBadge.className = "badge " + (ready ? "badge-green" : "badge-amber");

      if (configSection) configSection.classList.toggle("is-hosting", isHosting);
      if (toggleConfigBtn) toggleConfigBtn.classList.toggle("hidden", isHosting);
      if (isHosting && configForm) configForm.classList.add("hidden");
    }

    if (userNameEl && userEmailEl && userRoleEl && signOutBtn) {
      if (auth.status === "authenticated" && auth.user) {
        userNameEl.textContent = auth.user.name;
        userEmailEl.textContent = auth.user.email;
        const roleLabel = auth.user.role === "admin" ? "Admin" : "Staff";
        userRoleEl.textContent = roleLabel;
        userRoleEl.className = "badge " + (auth.user.role === "admin" ? "badge-green" : "badge-teal");
        signOutBtn.textContent = "Sign Out";
      } else {
        userNameEl.textContent = "Offline Preview";
        userEmailEl.textContent = "Sample Mode (No Login)";
        userRoleEl.textContent = "Sample";
        userRoleEl.className = "badge badge-slate";
        signOutBtn.textContent = "Sign In";
      }
    }

    const hideAdminNav = auth.status === "authenticated" && auth.user?.role !== "admin";
    document.querySelectorAll('[data-admin-only="true"]').forEach((el) => {
      el.classList.toggle("hidden", hideAdminNav);
    });
  }

  SRS.evaluateThresholdCandidates = function (bins, cycleNumber, thresholds, formattedTime) {
    const warn = Number(thresholds?.warningCount) || 6;
    const crit = Number(thresholds?.criticalCount) || 10;
    const cycleTag = cycleNumber ? `cycle-${cycleNumber}` : "live";
    const cycleLabel = cycleNumber ? `Batch #${cycleNumber}` : "the current uploaded batch";
    const tsLabel = formattedTime || "Live Sync";
    const candidates = [];

    (bins || []).forEach((bin) => {
      const count = Number(bin.count) || 0;
      if (count >= crit) {
        candidates.push({
          alertId: `${cycleTag}-${bin.id}-critical`,
          severity: "critical",
          title: `${bin.name} Critical Count (${count} items)`,
          message: `${bin.name} reached ${count} items in ${cycleLabel} (critical threshold: ${crit} items). Empty or inspect bin immediately.`,
          binId: bin.id,
          binName: bin.name,
          cycleNumber: cycleNumber || 0,
          itemCount: count,
          threshold: crit,
          timestamp: tsLabel,
          createdAtMs: Date.now()
        });
      } else if (count >= warn) {
        candidates.push({
          alertId: `${cycleTag}-${bin.id}-warning`,
          severity: "warning",
          title: `${bin.name} Warning Count (${count} items)`,
          message: `${bin.name} reached ${count} items in ${cycleLabel} (warning threshold: ${warn} items). Plan collection soon.`,
          binId: bin.id,
          binName: bin.name,
          cycleNumber: cycleNumber || 0,
          itemCount: count,
          threshold: warn,
          timestamp: tsLabel,
          createdAtMs: Date.now()
        });
      }
    });

    return candidates;
  };

  async function evaluateLiveThresholdAlerts(tsData) {
    if (!isAuthenticated() || !SRS.firebase || !SRS.firebase.isReady() || !tsData) {
      return;
    }

    const freshness = SRS.getTelemetryFreshness
      ? SRS.getTelemetryFreshness(tsData.latestCreatedAt)
      : { status: "live", isStale: false };
    if (freshness.status !== "live" || freshness.isStale) {
      return;
    }

    const cycleNumber =
      tsData.cycles?.currentCycle?.cycleNumber ||
      (tsData.cycles?.allCycles?.length ? tsData.cycles.allCycles[tsData.cycles.allCycles.length - 1].cycleNumber : 0);

    const candidates = SRS.evaluateThresholdCandidates(
      SRS.state.bins,
      cycleNumber || tsData.latestEntryId,
      SRS.state.station.thresholds,
      tsData.latestFormattedTime
    );

    for (const c of candidates) {
      const alreadyExists = SRS.state.liveAlerts.some((a) => a.id === c.alertId);
      if (alreadyExists) continue;
      try {
        await SRS.firebase.createAlertIfAbsent(c.alertId, c, SRS.state.auth.user);
      } catch (_err) {
        // Avoid interrupting live telemetry refresh if another user just created the same cycle doc
      }
    }
  }

  SRS.evaluateLiveThresholdAlerts = evaluateLiveThresholdAlerts;

  function openSidebar() {
    document.getElementById("sidebar")?.classList.add("open");
    document.getElementById("sidebar-backdrop")?.classList.add("open");
  }

  function closeSidebar() {
    document.getElementById("sidebar")?.classList.remove("open");
    document.getElementById("sidebar-backdrop")?.classList.remove("open");
  }

  function openModal(title, bodyHtml) {
    const root = document.getElementById("modal-root");
    const titleEl = document.getElementById("modal-title");
    const bodyEl = document.getElementById("modal-body");
    if (!root || !titleEl || !bodyEl) return;

    titleEl.textContent = title;
    bodyEl.innerHTML = bodyHtml;
    root.classList.remove("hidden");
  }

  function closeModal() {
    document.getElementById("modal-root")?.classList.add("hidden");
  }

  function navigateTo(sectionId, updateHash = true) {
    let target = SECTION_META[sectionId] ? sectionId : "overview";
    if (isStaffRestrictedSection(target)) {
      target = "overview";
      showToast("Admin role required to access that section.");
    }
    SRS.state.activeSection = target;

    if (updateHash && global.location.hash !== `#${target}`) {
      history.replaceState(null, "", `#${target}`);
    }

    document.querySelectorAll(".nav-link").forEach((link) => {
      const isMatch = link.getAttribute("data-section") === target;
      link.classList.toggle("active", isMatch);
      if (isMatch) {
        link.setAttribute("aria-current", "page");
      } else {
        link.removeAttribute("aria-current");
      }
    });

    const titleEl = document.getElementById("page-title");
    const subEl = document.getElementById("page-subtitle");
    if (titleEl) titleEl.textContent = SECTION_META[target].title;
    if (subEl) subEl.textContent = SECTION_META[target].subtitle;

    renderActiveView();
    closeSidebar();
  }

  function updateTelemetryChrome() {
    const { telemetry, station } = SRS.state;
    const chip = document.getElementById("topbar-source-chip");
    const dot = document.getElementById("topbar-source-dot");
    const text = document.getElementById("topbar-source-text");
    const syncText = document.getElementById("topbar-last-sync");
    const refreshBtn = document.getElementById("topbar-refresh-btn");
    const sidebarCloud = document.getElementById("sidebar-cloud-status");
    const settingsBadge = document.getElementById("settings-ts-status-badge");

    if (chip && dot && text) {
      chip.className = "chip";
      dot.className = "status-dot";
      const freshness = telemetry.mode === "live" && SRS.getTelemetryFreshness
        ? SRS.getTelemetryFreshness(telemetry.latestCreatedAt)
        : null;
      if (telemetry.connectionStatus === "updating" || telemetry.isLoading) {
        chip.classList.add("chip-warning");
        dot.classList.add("dot-amber");
        text.textContent = "Updating";
      } else if (telemetry.connectionStatus === "error") {
        chip.classList.add("chip-danger");
        dot.classList.add("dot-red");
        text.textContent = "Connection Error";
      } else if (telemetry.connectionStatus === "connected" || telemetry.mode === "live") {
        if (freshness && freshness.status === "delayed") {
          chip.classList.add("chip-warning");
          dot.classList.add("dot-amber");
          text.textContent = "API OK · Delayed Data";
        } else if (freshness && freshness.isStale) {
          chip.classList.add("chip-warning");
          dot.classList.add("dot-amber");
          text.textContent = "API OK · Stale Data";
        } else {
          chip.classList.add("chip-soft");
          dot.classList.add("dot-green");
          text.textContent = "Connected (Live)";
        }
      } else {
        chip.classList.add("chip-soft");
        dot.classList.add("dot-green");
        text.textContent = "Sample Telemetry";
      }
    }

    if (syncText) {
      if (telemetry.mode === "live" && telemetry.latestEntryId) {
        const freshness = SRS.getTelemetryFreshness
          ? SRS.getTelemetryFreshness(telemetry.latestCreatedAt)
          : null;
        const ageText = freshness && freshness.ageLabel ? ` (${freshness.ageLabel})` : "";
        syncText.textContent = `Entry #${telemetry.latestEntryId} · ${telemetry.lastSyncedAt || "Unknown"}${ageText}`;
      } else if (telemetry.isLoading) {
        syncText.textContent = "Fetching feeds...";
      } else if (telemetry.connectionStatus === "error") {
        syncText.textContent = "Connection Error (sample fallback)";
      } else {
        syncText.textContent = "Sample data active";
      }
    }

    if (refreshBtn) {
      refreshBtn.classList.toggle("spinning", Boolean(telemetry.isLoading));
      refreshBtn.disabled = Boolean(telemetry.isLoading);
    }

    if (sidebarCloud) {
      if (telemetry.connectionStatus === "updating") {
        sidebarCloud.textContent = "ThingSpeak: Updating...";
      } else if (telemetry.connectionStatus === "error") {
        sidebarCloud.textContent = "ThingSpeak: Connection Error";
      } else if (telemetry.mode === "live" && station.thingspeak.channelId) {
        const freshness = SRS.getTelemetryFreshness
          ? SRS.getTelemetryFreshness(telemetry.latestCreatedAt)
          : null;
        sidebarCloud.textContent =
          freshness && freshness.status === "delayed"
            ? `ThingSpeak: Delayed (#${station.thingspeak.channelId}) · ${freshness.ageLabel}`
            : freshness && freshness.isStale
              ? `ThingSpeak: Stale (#${station.thingspeak.channelId}) · ${freshness.ageLabel}`
              : `ThingSpeak: Live (#${station.thingspeak.channelId}) · firmware batch 120s`;
      } else {
        sidebarCloud.textContent = "ThingSpeak: Sample Mode";
      }
    }

    if (settingsBadge) {
      settingsBadge.className = "badge";
      if (telemetry.connectionStatus === "error") {
        settingsBadge.classList.add("badge-red");
      } else if (telemetry.mode === "live") {
        const freshness = SRS.getTelemetryFreshness
          ? SRS.getTelemetryFreshness(telemetry.latestCreatedAt)
          : null;
        if (freshness && freshness.status === "stale") {
          settingsBadge.classList.add("badge-orange");
        } else if (freshness && freshness.isStale) {
          settingsBadge.classList.add("badge-amber");
        } else {
          settingsBadge.classList.add("badge-green");
        }
      } else {
        settingsBadge.classList.add("badge-amber");
      }
      settingsBadge.textContent = station.thingspeak.status;
    }
  }

  function refreshCurrentSectionForTelemetry() {
    const activeEl = document.activeElement;
    const isEditingSettings =
      SRS.state.activeSection === "settings" &&
      activeEl &&
      ["INPUT", "SELECT", "TEXTAREA"].includes(activeEl.tagName) &&
      activeEl.closest &&
      activeEl.closest("#settings-form");
    const isModalOpen = !document.getElementById("modal-root")?.classList.contains("hidden");

    if (isEditingSettings || isModalOpen) {
      updateTelemetryChrome();
      return;
    }
    renderActiveView();
  }

  function startAutoRefresh() {
    SRS.state.telemetry.autoRefreshEnabled = true;
    if (autoRefreshTimerId !== null) {
      return;
    }
    autoRefreshTimerId = global.setInterval(() => {
      syncThingSpeak(false);
    }, AUTO_REFRESH_INTERVAL_MS);
  }

  function stopAutoRefresh() {
    if (autoRefreshTimerId !== null) {
      global.clearInterval(autoRefreshTimerId);
      autoRefreshTimerId = null;
    }
    SRS.state.telemetry.autoRefreshEnabled = false;
  }

  async function syncThingSpeak(showSuccessToast = true) {
    if (!isAuthenticated()) {
      stopAutoRefresh();
      if (showSuccessToast) {
        showToast("Sign in with Firebase Admin or Staff to sync Live ThingSpeak.");
      }
      return;
    }

    if (isRequestInFlight) {
      return;
    }

    const channelId = SRS.state.station.thingspeak.channelId.trim();
    const readKey = SRS.state.station.thingspeak.readKey.trim();

    if (!channelId) {
      stopAutoRefresh();
      SRS.state.telemetry.mode = "error";
      SRS.state.telemetry.connectionStatus = "error";
      SRS.state.telemetry.hasLiveData = false;
      SRS.state.telemetry.isLoading = false;
      SRS.state.telemetry.error = "No ThingSpeak Channel ID configured yet.";
      SRS.state.station.thingspeak.status = "Channel ID Not Configured";
      renderActiveView();
      if (showSuccessToast) {
        showToast(isAdmin() ? "Enter a ThingSpeak Channel ID in Settings first." : "ThingSpeak is not configured yet. Ask an Admin.");
      }
      return;
    }

    isRequestInFlight = true;
    SRS.state.telemetry.isLoading = true;
    SRS.state.telemetry.connectionStatus = "updating";
    SRS.state.telemetry.error = null;
    refreshCurrentSectionForTelemetry();

    try {
      const tsData = await SRS.thingspeak.fetchChannelData({
        channelId,
        readKey,
        days: 30,
        results: 8000
      });
      const sessionData = await SRS.firebase.syncStationSession({
        channelId,
        feeds: tsData.feeds,
        dailyHistory: tsData.dailyHistory
      });
      Object.assign(tsData, sessionData);
      lastTsData = tsData;
      SRS.applyThingSpeakData(tsData);
      await evaluateLiveThresholdAlerts(tsData);
      refreshCurrentSectionForTelemetry();
      if (showSuccessToast) {
        showToast(`Synced Entry #${tsData.latestEntryId} from ThingSpeak.`);
      }
    } catch (err) {
      const msg = err && err.message ? err.message : "Unable to reach ThingSpeak.";
      if (SRS.state.telemetry.hasLiveData) {
        // Retain last successfully retrieved live readings instead of zeroing or falling back
        SRS.state.telemetry.isLoading = false;
        SRS.state.telemetry.connectionStatus = "error";
        SRS.state.telemetry.error = msg;
        SRS.state.station.thingspeak.status = `Connection Error (#${channelId})`;
        refreshCurrentSectionForTelemetry();
        if (showSuccessToast) {
          showToast("Connection Error. Retaining last retrieved readings.");
        }
      } else {
        SRS.state.telemetry.mode = "error";
        SRS.state.telemetry.connectionStatus = "error";
        SRS.state.telemetry.hasLiveData = false;
        SRS.state.telemetry.isLoading = false;
        SRS.state.telemetry.error = msg;
        SRS.state.station.thingspeak.status = `Connection Error (${channelId})`;

        refreshCurrentSectionForTelemetry();

        if (showSuccessToast) {
          showToast("ThingSpeak unavailable. No live sensor data received.");
        }
      }
    } finally {
      isRequestInFlight = false;
    }
  }

  function renderActiveView() {
    const main = document.getElementById("main-content");
    if (!main) return;

    const section = SRS.state.activeSection;
    const renderer = SRS.views[section];
    const bannerHtml = SRS.renderTelemetryBanner ? SRS.renderTelemetryBanner() : "";
    const contentHtml = renderer ? renderer() : "<p>Section not found.</p>";
    main.innerHTML = `${bannerHtml}${contentHtml}`;

    if (section === "overview") {
      const telemetry = SRS.state.telemetry;
      const hasDisplayableData =
        telemetry.mode === "live" || telemetry.mode === "sample";

      if (hasDisplayableData) {
        const data = SRS.state.chartRange === "30c"
          ? SRS.state.history30c
          : SRS.state.history7c;

        SRS.renderHistoricalChart("overview-history-chart", data);
      }
    }
    else if (section === "analytics") {
      if (SRS.state.telemetry.mode === "live") {
        SRS.renderHistoricalChart("analytics-cycle-chart", SRS.state.cycles.cycleChartData);
        const rawAll = SRS.state.telemetry.rawFeeds || [];
        const rawSlice = SRS.state.rawChartWindow === "all" ? rawAll : rawAll.slice(-30);
        SRS.renderRawFeedLineChart("analytics-raw-line-chart", rawSlice);
      } else {
        SRS.renderRawFeedLineChart("analytics-raw-line-chart", []);
      }
      SRS.renderDonutChart("analytics-donut-chart", SRS.state.bins);
      SRS.renderHourlyChart("analytics-hourly-chart", SRS.state.hourlyActivity);
    }

    bindViewEvents();
    updateAlertBadge();
    updateTelemetryChrome();
  }

  function bindViewEvents() {
    const main = document.getElementById("main-content");
    if (!main) return;

    // Retry ThingSpeak from error banner
    const retryBannerBtn = document.getElementById("banner-retry-ts-btn");
    if (retryBannerBtn) {
      retryBannerBtn.addEventListener("click", () => {
        syncThingSpeak(true);
      });
    }

    // Overview chart timeframe switch
    main.querySelectorAll("[data-chart-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SRS.state.chartRange = btn.getAttribute("data-chart-range");
        renderActiveView();
      });
    });

    // Analytics raw ThingSpeak range switch
    main.querySelectorAll("[data-raw-range]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SRS.state.rawChartWindow = btn.getAttribute("data-raw-range");
        renderActiveView();
      });
    });

    // Cross-section navigation buttons
    main.querySelectorAll("[data-navigate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateTo(btn.getAttribute("data-navigate"));
      });
    });

    // Bin Monitoring: Simulate disposal event (Sample mode only)
    main.querySelectorAll("[data-simulate-bin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (SRS.state.telemetry.mode === "live") return;
        const binId = btn.getAttribute("data-simulate-bin");
        const bin = SRS.state.bins.find((b) => b.id === binId);
        if (!bin) return;

        bin.count += 1;

        const labels = {
          metal: { item: "Simulated aluminium can detected", sensor: "M18 Inductive Sensor + FC-51 IR #1" },
          other: { item: "Simulated PET bottle sorted", sensor: "FC-51 IR #2" },
          general: { item: "Simulated general waste deposited", sensor: "FC-51 IR #3" }
        };

        SRS.state.recentActivity.unshift({
          id: `ACT-${Date.now()}`,
          binId: bin.id,
          binName: bin.name,
          item: labels[binId].item,
          sensor: labels[binId].sensor,
          time: "Just now"
        });

        const syncEl = document.getElementById("topbar-last-sync");
        if (syncEl) syncEl.textContent = "Last update: Just now";

        renderActiveView();
        showToast(`Logged 1 sample item in ${bin.name}`);
      });
    });

    // Bin Monitoring: Reset Sample Count (Sample mode only)
    main.querySelectorAll("[data-empty-bin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (SRS.state.telemetry.mode === "live") return;
        const binId = btn.getAttribute("data-empty-bin");
        const bin = SRS.state.bins.find((b) => b.id === binId);
        if (!bin) return;

        bin.count = 0;
        bin.lastUpdatedLabel = "Sample Reset";
        renderActiveView();
        showToast(`${bin.name} sample count reset to 0.`);
      });
    });

    // Analytics: CSV Export (actual ThingSpeak readings & cycles in live mode; sample counts in sample mode)
    const exportBtn = document.getElementById("export-csv-btn");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const csvCell = (val) => {
          const s = String(val === null || val === undefined ? "" : val);
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };

        const isLive = SRS.state.telemetry.mode === "live";
        const rows = [];
        let filename = "smart-recycling-station-sample.csv";

        if (isLive) {
          filename = "smart-recycling-station-thingspeak-data.csv";
          rows.push(["# Completed & Active 2-Minute Cycles"]);
          rows.push([
            "Cycle",
            "Status",
            "StartTime",
            "EndTime",
            "Uploads",
            "Bin 3 - General Waste (Field 1)",
            "Bin 2 - Other Recyclables (Field 2)",
            "Bin 1 - Metal (Field 3)",
            "TotalItems",
            "RecyclingRatePercent"
          ]);
          (SRS.state.cycles.allCycles || []).forEach((c) => {
            rows.push([
              `Batch #${c.cycleNumber}`,
              c.status,
              c.startTime,
              c.endTime,
              c.readingCount,
              c.metal,
              c.other,
              c.general,
              c.total,
              c.recyclingRate
            ]);
          });

          rows.push([]);
          rows.push(["# Actual ThingSpeak Readings (Fields 1-4)"]);
          rows.push([
            "EntryID",
            "CreatedAt",
            "Bin 3 - General Waste (Field 1)",
            "Bin 2 - Other Recyclables (Field 2)",
            "Bin 1 - Metal (Field 3)",
            "M18_Field4_Detection_Count",
            "M18_Detection_Label"
          ]);
          (SRS.state.telemetry.rawFeeds || []).forEach((f) => {
            rows.push([
              f.entry_id,
              f.created_at,
              f.field1,
              f.field2,
              f.field3,
              f.field4Status ? f.field4Status.raw : "",
              f.field4Status ? f.field4Status.label : ""
            ]);
          });
        } else {
          rows.push(["Bin", "SampleItemCount", "SampleCountTarget"]);
          SRS.state.bins.forEach((b) => rows.push([b.name, b.count, b.sampleTarget]));
        }

        const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        link.click();
        URL.revokeObjectURL(url);
        showToast(isLive ? "ThingSpeak cycles & readings CSV exported." : "Sample item counts CSV exported.");
      });
    }

    // Alerts: Filter tabs
    main.querySelectorAll("[data-alert-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SRS.state.alertFilter = btn.getAttribute("data-alert-filter");
        renderActiveView();
      });
    });

    // Alerts: Acknowledge / Resolve / Delete
    main.querySelectorAll("[data-ack-alert]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-ack-alert");
        if (isAuthenticated()) {
          try {
            await SRS.firebase.acknowledgeAlert(id, SRS.state.auth.user);
            showToast("Alert acknowledged in Firestore.");
          } catch (err) {
            showToast(err?.message || "Failed to acknowledge alert.");
          }
          return;
        }
        const alert = SRS.state.sampleAlerts.find((a) => a.id === id);
        if (alert) {
          alert.acknowledged = true;
          renderActiveView();
          showToast("Sample alert acknowledged.");
        }
      });
    });

    main.querySelectorAll("[data-resolve-alert]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-resolve-alert");
        if (isAuthenticated()) {
          try {
            await SRS.firebase.resolveAlert(id, SRS.state.auth.user);
            showToast("Alert marked resolved in Firestore.");
          } catch (err) {
            showToast(err?.message || "Failed to resolve alert.");
          }
          return;
        }
        const alert = SRS.state.sampleAlerts.find((a) => a.id === id);
        if (alert) {
          alert.resolved = true;
          alert.acknowledged = true;
          renderActiveView();
          showToast("Sample alert marked as resolved.");
        }
      });
    });

    main.querySelectorAll("[data-delete-alert]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!isAdmin()) {
          showToast("Only Admin accounts can delete alerts.");
          return;
        }
        const id = btn.getAttribute("data-delete-alert");
        try {
          await SRS.firebase.deleteAlert(id);
          showToast("Alert deleted from Firestore.");
        } catch (err) {
          showToast(err?.message || "Failed to delete alert.");
        }
      });
    });

    const ackAllBtn = document.getElementById("ack-all-alerts-btn");
    if (ackAllBtn) {
      ackAllBtn.addEventListener("click", async () => {
        const activeList = SRS.getVisibleAlerts().filter((a) => !a.resolved && !a.acknowledged);
        if (activeList.length === 0) {
          showToast("No unacknowledged active alerts.");
          return;
        }
        if (isAuthenticated()) {
          try {
            await Promise.all(
              activeList.map((a) => SRS.firebase.acknowledgeAlert(a.id, SRS.state.auth.user))
            );
            showToast(`Acknowledged ${activeList.length} alert(s) in Firestore.`);
          } catch (err) {
            showToast(err?.message || "Failed to acknowledge alerts.");
          }
          return;
        }
        activeList.forEach((a) => {
          a.acknowledged = true;
        });
        renderActiveView();
        showToast("All active sample alerts acknowledged.");
      });
    }

    // User Management: Search & Role filter
    const searchInput = document.getElementById("user-search-input");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        const cursorPos = e.target.selectionStart;
        SRS.state.userSearch = e.target.value;
        renderActiveView();
        const freshInput = document.getElementById("user-search-input");
        if (freshInput) {
          freshInput.focus();
          freshInput.setSelectionRange(cursorPos, cursorPos);
        }
      });
    }

    const roleSelect = document.getElementById("user-role-select");
    if (roleSelect) {
      roleSelect.addEventListener("change", (e) => {
        SRS.state.userRoleFilter = e.target.value;
        renderActiveView();
      });
    }

    main.querySelectorAll("[data-user-role-select]").forEach((sel) => {
      sel.addEventListener("change", async (e) => {
        if (!isAdmin()) return;
        const uid = sel.getAttribute("data-user-role-select");
        if (uid === SRS.state.auth.user?.uid) {
          showToast("You cannot change your own role.");
          renderActiveView();
          return;
        }
        const nextRole = e.target.value;
        try {
          await SRS.firebase.updateUserProfile(uid, { role: nextRole });
          showToast(`Updated role to ${nextRole === "admin" ? "Admin" : "Staff"}.`);
        } catch (err) {
          showToast(err?.message || "Failed to update user role.");
          renderActiveView();
        }
      });
    });

    main.querySelectorAll("[data-toggle-user]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.getAttribute("data-toggle-user");
        const user = SRS.state.users.find((u) => (u.uid || u.id) === id);
        if (!user) return;
        if (isAuthenticated()) {
          if (!isAdmin()) {
            showToast("Admin role required.");
            return;
          }
          if (id === SRS.state.auth.user?.uid) {
            showToast("You cannot deactivate your own account.");
            return;
          }
          const nextStatus = user.status === "active" ? "inactive" : "active";
          try {
            await SRS.firebase.updateUserProfile(id, { status: nextStatus });
            showToast(`Updated ${user.name} status to ${nextStatus}.`);
          } catch (err) {
            showToast(err?.message || "Failed to update user status.");
          }
          return;
        }
        user.status = user.status === "active" ? "inactive" : "active";
        renderActiveView();
        showToast(`Updated ${user.name} status to ${user.status} (sample).`);
      });
    });

    const addUserBtn = document.getElementById("open-add-user-btn");
    if (addUserBtn) {
      addUserBtn.addEventListener("click", () => {
        const authMode = isAuthenticated();
        openModal(
          authMode ? "Create Firebase Station User" : "Add Team Member (Sample Preview)",
          `
            <form id="add-user-form" style="display:flex; flex-direction:column; gap:14px;">
              <div class="form-field">
                <label class="form-label" for="new-user-name">Full Name</label>
                <input id="new-user-name" class="input" type="text" placeholder="e.g. Siti Aishah" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="new-user-email">Email Address</label>
                <input id="new-user-email" class="input" type="email" placeholder="staff@uthm.edu.my" required />
              </div>
              ${
                authMode
                  ? `<div class="form-field">
                       <label class="form-label" for="new-user-password">Temporary Password (min 6 chars)</label>
                       <input id="new-user-password" class="input" type="password" minlength="6" autocomplete="new-password" placeholder="At least 6 characters" required />
                     </div>`
                  : ""
              }
              <div class="form-field">
                <label class="form-label" for="new-user-role">Role</label>
                <select id="new-user-role" class="select">
                  <option value="staff">Staff (Monitor &amp; Manage Alerts)</option>
                  <option value="admin">Admin (Full Station Control)</option>
                </select>
              </div>
              <div class="form-field">
                <label class="form-label" for="new-user-dept">Assigned Unit / Department</label>
                <input id="new-user-dept" class="input" type="text" value="UTHM Campus" />
              </div>
              <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:6px;">
                <button type="button" class="btn btn-secondary" id="cancel-modal-btn">Cancel</button>
                <button type="submit" id="save-new-user-btn" class="btn btn-primary">${authMode ? "Create User Account" : "Add Sample Member"}</button>
              </div>
            </form>
          `
        );

        document.getElementById("cancel-modal-btn")?.addEventListener("click", closeModal);
        document.getElementById("add-user-form")?.addEventListener("submit", async (ev) => {
          ev.preventDefault();
          const name = document.getElementById("new-user-name").value.trim();
          const email = document.getElementById("new-user-email").value.trim();
          const role = document.getElementById("new-user-role").value;
          const department = document.getElementById("new-user-dept").value.trim() || "UTHM Campus";
          if (!name || !email) return;

          if (authMode) {
            if (!isAdmin()) {
              showToast("Only Admins can create accounts.");
              return;
            }
            const password = document.getElementById("new-user-password")?.value || "";
            const submitBtn = document.getElementById("save-new-user-btn");
            if (submitBtn) {
              submitBtn.disabled = true;
              submitBtn.textContent = "Creating...";
            }
            try {
              await SRS.firebase.createUserAccount(
                { name, email, password, role, status: "active", department },
                SRS.state.auth.user
              );
              closeModal();
              showToast(`Created Firebase ${role === "admin" ? "Admin" : "Staff"} account for ${name}.`);
            } catch (err) {
              if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = "Create User Account";
              }
              showToast(err?.message || "Failed to create user account.");
            }
            return;
          }

          SRS.state.users.unshift({
            id: `USR-${Date.now()}`,
            uid: `USR-${Date.now()}`,
            name,
            email,
            role,
            department,
            lastActive: "Sample preview",
            status: "active"
          });
          closeModal();
          renderActiveView();
          showToast(`${name} added to sample preview directory.`);
        });
      });
    }

    // Settings Form & ThingSpeak Actions
    const toggleKeyBtn = document.getElementById("toggle-read-key-btn");
    if (toggleKeyBtn) {
      toggleKeyBtn.addEventListener("click", () => {
        const keyInput = document.getElementById("cfg-ts-read");
        if (!keyInput) return;
        const isMasked = keyInput.type === "password";
        keyInput.type = isMasked ? "text" : "password";
        toggleKeyBtn.textContent = isMasked ? "Hide" : "Show";
      });
    }

    function readSettingsValues() {
      const warnVal = Math.round(Number(document.getElementById("cfg-warn-count")?.value) || 6);
      const critVal = Math.round(Number(document.getElementById("cfg-crit-count")?.value) || 10);

      if (warnVal < 1) {
        showToast("Warning item count must be at least 1.");
        return null;
      }
      if (warnVal >= critVal) {
        showToast("Warning item threshold must be lower than Critical threshold.");
        return null;
      }

      return {
        stationName: document.getElementById("cfg-station-name").value.trim(),
        location: document.getElementById("cfg-station-location").value.trim(),
        sampleIntervalSec: Number(document.getElementById("cfg-interval").value) || 120,
        channelId: document.getElementById("cfg-ts-channel").value.trim(),
        readKey: document.getElementById("cfg-ts-read").value.trim(),
        warningCount: warnVal,
        criticalCount: critVal
      };
    }

    async function persistSettings(values) {
      if (isAuthenticated()) {
        if (!isAdmin()) {
          showToast("Admin role required to update settings.");
          return false;
        }
        await SRS.firebase.saveSettings(values, SRS.state.auth.user);
      }
      SRS.applySettingsFromFirestore({
        stationName: values.stationName,
        location: values.location,
        sampleIntervalSec: values.sampleIntervalSec,
        thingspeak: { channelId: values.channelId, readKey: values.readKey },
        thresholds: { warningCount: values.warningCount, criticalCount: values.criticalCount }
      });
      return true;
    }

    const connectTsBtn = document.getElementById("connect-thingspeak-btn");
    if (connectTsBtn) {
      connectTsBtn.addEventListener("click", async () => {
        const vals = readSettingsValues();
        if (!vals) return;
        try {
          if (!(await persistSettings(vals))) return;
          if (!isAuthenticated()) {
            showToast("Sign in with Firebase Admin to connect Live ThingSpeak.");
            return;
          }
          startAutoRefresh();
          await syncThingSpeak(true);
        } catch (err) {
          showToast(err?.message || "Failed to save settings to Firestore.");
        }
      });
    }

    const sampleModeBtn = document.getElementById("use-sample-mode-btn");
    if (sampleModeBtn) {
      sampleModeBtn.addEventListener("click", () => {
        stopAutoRefresh();
        lastTsData = null;
        SRS.restoreSampleData("sample", null, { preserveCredentials: isAuthenticated() });
        renderActiveView();
        showToast("Switched view to Sample Telemetry (Firestore alerts remain isolated).");
      });
    }

    const settingsForm = document.getElementById("settings-form");
    if (settingsForm) {
      settingsForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const vals = readSettingsValues();
        if (!vals) return;
        try {
          if (!(await persistSettings(vals))) return;
          if (!vals.channelId) {
            stopAutoRefresh();
          }
          if (isAuthenticated() && lastTsData) {
            await evaluateLiveThresholdAlerts(lastTsData);
          }
          renderActiveView();
          showToast(isAuthenticated() ? "Settings saved to Firestore." :
          "Applied to offline sample preview.");
        } catch (err) {
          showToast(err?.message || "Failed to save settings.");
        }
      });
    }
  }

  function enterSamplePreviewMode(message) {
    pendingAuthError = null;
    stopAutoRefresh();
    clearFirestoreListeners();
    lastSyncedChannelKey = "";
    lastTsData = null;

    SRS.state.auth = {
      status: "sample_preview",
      user: null,
      firebaseConfigured: Boolean(SRS.firebase && SRS.firebase.isReady()),
      error: null
    };
    SRS.setLiveAlerts([]);
    SRS.restoreSampleData("sample", null);
    SRS.restoreSampleUsers();
    if (typeof SRS.clearSensitiveStationConfig === "function") {
      SRS.clearSensitiveStationConfig();
    }
    SRS.syncVisibleAlerts();
    updateAuthChrome();
    navigateTo("overview", false);
    if (message) showToast(message);
  }

  function startAuthenticatedSession(userProfile) {
    pendingAuthError = null;
    clearFirestoreListeners();
    stopAutoRefresh();
    lastSyncedChannelKey = "";
    lastTsData = null;

    SRS.state.auth = {
      status: "authenticated",
      user: userProfile,
      firebaseConfigured: true,
      error: null
    };

    SRS.setLiveAlerts([]);
    SRS.syncVisibleAlerts();

    let hasOpenedInitialView = false;

    function openInitialDashboard() {
      if (hasOpenedInitialView) return;

      hasOpenedInitialView = true;
      updateAuthChrome();

      const initialHash = global.location.hash.replace("#", "");
      const nextSection =
        SECTION_META[initialHash] && !isStaffRestrictedSection(initialHash)
          ? initialHash
          : "overview";

      navigateTo(nextSection, false);
    }

    if (typeof SRS.firebase.subscribeCurrentUserProfile === "function") {
      unsubscribeCurrentUser = SRS.firebase.subscribeCurrentUserProfile(
        userProfile.uid,
        userProfile.email,
        (reason) => {
          terminateSessionImmediately(reason);
        },
        (updatedProfile) => {
          const prevRole = SRS.state.auth.user?.role;
          SRS.state.auth.user = updatedProfile;
          updateAuthChrome();

          if (prevRole !== updatedProfile.role) {
            if (updatedProfile.role === "admin" && !unsubscribeUsers) {
              unsubscribeUsers = SRS.firebase.subscribeUsers(
                (usersList) => {
                  SRS.state.users = usersList;
                  if (SRS.state.activeSection === "user-management") {
                    renderActiveView();
                  }
                },
                (err) => {
                  showToast(err?.message || "Unable to load users from Firestore.");
                }
              );
            } else if (
              updatedProfile.role !== "admin" &&
              typeof unsubscribeUsers === "function"
            ) {
              unsubscribeUsers();
              unsubscribeUsers = null;
              SRS.state.users = [];
            }

            if (isStaffRestrictedSection(SRS.state.activeSection)) {
              navigateTo("overview", true);
            } else {
              renderActiveView();
            }
          }
        }
      );
    }

    unsubscribeSettings = SRS.firebase.subscribeSettings(
      (cfg) => {
        if (!cfg) {
          SRS.state.telemetry.mode = "error";
          SRS.state.telemetry.connectionStatus = "error";
          SRS.state.telemetry.hasLiveData = false;
          SRS.state.telemetry.isLoading = false;
          SRS.state.telemetry.error = "Station settings have not been configured yet.";
          SRS.state.station.thingspeak.status = "Not Configured";

          openInitialDashboard();
          renderActiveView();
          return;
        }

        SRS.applySettingsFromFirestore(cfg);

        const channelKey =
          `${cfg.thingspeak?.channelId || ""}|${cfg.thingspeak?.readKey || ""}`;

        if (cfg.thingspeak?.channelId && channelKey !== lastSyncedChannelKey) {
          lastSyncedChannelKey = channelKey;
          startAutoRefresh();
          syncThingSpeak(false);
        } else if (!cfg.thingspeak?.channelId) {
          lastSyncedChannelKey = "";
          stopAutoRefresh();

          SRS.state.telemetry.mode = "error";
          SRS.state.telemetry.connectionStatus = "error";
          SRS.state.telemetry.hasLiveData = false;
          SRS.state.telemetry.isLoading = false;
          SRS.state.telemetry.error = "No ThingSpeak Channel ID configured yet.";
          SRS.state.station.thingspeak.status = "Not Configured";
        } else if (lastTsData) {
          evaluateLiveThresholdAlerts(lastTsData);
        }

        openInitialDashboard();
        renderActiveView();
      },
      (err) => {
        SRS.state.telemetry.mode = "error";
        SRS.state.telemetry.connectionStatus = "error";
        SRS.state.telemetry.hasLiveData = false;
        SRS.state.telemetry.isLoading = false;
        SRS.state.telemetry.error =
          err?.message || "Unable to read station settings from Firestore.";

        openInitialDashboard();
        showToast(err?.message || "Unable to read station settings from Firestore.");
        renderActiveView();
      }
    );

    unsubscribeAlerts = SRS.firebase.subscribeAlerts(
      (alertsList) => {
        SRS.setLiveAlerts(alertsList);
        updateAlertBadge();

        if (
          SRS.state.activeSection === "alerts" ||
          SRS.state.activeSection === "overview"
        ) {
          renderActiveView();
        }
      },
      (err) => {
        showToast(err?.message || "Unable to read alerts from Firestore.");
      }
    );

    if (userProfile.role === "admin") {
      unsubscribeUsers = SRS.firebase.subscribeUsers(
        (usersList) => {
          SRS.state.users = usersList;
          if (SRS.state.activeSection === "user-management") {
            renderActiveView();
          }
        },
        (err) => {
          showToast(err?.message || "Unable to load users from Firestore.");
        }
      );
    } else {
      SRS.state.users = [];
    }
  }

  function populateFirebaseConfigInputs() {
    if (!SRS.firebase) return;
    const cfg = SRS.firebase.getStoredConfig();
    if (!cfg) return;
    const map = {
      "fb-api-key": cfg.apiKey || "",
      "fb-auth-domain": cfg.authDomain || "",
      "fb-project-id": cfg.projectId || "",
      "fb-app-id": cfg.appId || ""
    };
    Object.keys(map).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = map[id];
    });
  }

  function wireFirebaseAuthObserver() {
    if (!SRS.firebase || !SRS.firebase.isReady()) return;
    SRS.firebase.observeAuthState((authEvent) => {
      if (authEvent.status === "authenticated" && authEvent.user) {
        startAuthenticatedSession(authEvent.user);
      } else {
        clearFirestoreListeners();
        stopAutoRefresh();
        lastSyncedChannelKey = "";
        lastTsData = null;
        SRS.setLiveAlerts([]);
        SRS.restoreSampleData("sample", null);
        SRS.restoreSampleUsers();
        if (typeof SRS.clearSensitiveStationConfig === "function") {
          SRS.clearSensitiveStationConfig();
        }

        // Keep offline sample preview if user explicitly selected it and signed-out state fired at startup
        if (SRS.state.auth.status !== "sample_preview") {
          clearRenderedAppDom();
          const finalError = authEvent.error || pendingAuthError || null;
          pendingAuthError = null;
          SRS.state.auth = {
            status: "unauthenticated",
            user: null,
            firebaseConfigured: SRS.firebase.isReady(),
            error: finalError
          };
          updateAuthChrome();
        }
      }
    });
  }

  async function init() {
    document.querySelectorAll(".nav-link").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        navigateTo(link.getAttribute("data-section"));
      });
    });

    document.getElementById("topbar-refresh-btn")?.addEventListener("click", () => {
      if (!isAuthenticated()) {
        showToast("Offline Sample Preview only. Sign in with Firebase to sync Live ThingSpeak.");
        return;
      }
      if (!SRS.state.station.thingspeak.channelId.trim()) {
        if (isAdmin()) {
          navigateTo("settings");
          showToast("Configure your ThingSpeak Channel ID in Settings to sync live data.");
        } else {
          showToast("ThingSpeak Channel ID is not configured yet. Contact an Admin.");
        }
        return;
      }
      startAutoRefresh();
      syncThingSpeak(true);
    });

    document.getElementById("sign-out-btn")?.addEventListener("click", async () => {
      pendingAuthError = null;
      clearFirestoreListeners();
      stopAutoRefresh();
      lastSyncedChannelKey = "";
      lastTsData = null;
      SRS.setLiveAlerts([]);
      SRS.restoreSampleData("sample", null);
      SRS.restoreSampleUsers();
      if (typeof SRS.clearSensitiveStationConfig === "function") {
        SRS.clearSensitiveStationConfig();
      }
      clearRenderedAppDom();

      if (isAuthenticated() && SRS.firebase) {
        try {
          SRS.state.auth.status = "unauthenticated";
          await SRS.firebase.signOut();
          showToast("Signed out.");
        } catch (err) {
          showToast(err?.message || "Error signing out.");
        }
        return;
      }
      SRS.state.auth = {
        status: "unauthenticated",
        user: null,
        firebaseConfigured: Boolean(SRS.firebase && SRS.firebase.isReady()),
        error: null
      };
      updateAuthChrome();
    });

    document.getElementById("toggle-firebase-config-btn")?.addEventListener("click", () => {
      const form = document.getElementById("firebase-config-form");
      if (form) form.classList.toggle("hidden");
    });

    document.getElementById("fb-paste-json")?.addEventListener("input", (e) => {
      if (!SRS.firebase) return;
      try {
        const parsed = SRS.firebase.parseFirebaseConfigInput(e.target.value);
        document.getElementById("fb-api-key").value = parsed.apiKey || "";
        document.getElementById("fb-auth-domain").value = parsed.authDomain || "";
        document.getElementById("fb-project-id").value = parsed.projectId || "";
        document.getElementById("fb-app-id").value = parsed.appId || "";
      } catch (_err) {
        // Ignore partial input while pasting/typing
      }
    });

    document.getElementById("clear-firebase-config-btn")?.addEventListener("click", () => {
      if (SRS.firebase) SRS.firebase.clearConfig();
      ["fb-paste-json", "fb-api-key", "fb-auth-domain", "fb-project-id", "fb-app-id"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
      SRS.state.auth.error = null;
      updateAuthChrome();
      showToast("Cleared saved Firebase config from browser.");
    });

    document.getElementById("firebase-config-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!SRS.firebase) return;
      const candidate = {
        apiKey: document.getElementById("fb-api-key")?.value.trim(),
        authDomain: document.getElementById("fb-auth-domain")?.value.trim(),
        projectId: document.getElementById("fb-project-id")?.value.trim(),
        appId: document.getElementById("fb-app-id")?.value.trim()
      };
      try {
        const saved = SRS.firebase.saveConfig(candidate);
        const res = await SRS.firebase.init(saved);
        if (!res.ready) {
          throw new Error(res.error || "Unable to initialize Firebase.");
        }
        SRS.state.auth.error = null;
        SRS.state.auth.firebaseConfigured = true;
        document.getElementById("firebase-config-form")?.classList.add("hidden");
        wireFirebaseAuthObserver();
        updateAuthChrome();
        showToast("Firebase configuration saved and initialized.");
      } catch (err) {
        SRS.state.auth.error = err?.message || "Invalid Firebase configuration.";
        updateAuthChrome();
      }
    });

    document.getElementById("login-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!SRS.firebase || !SRS.firebase.isReady()) {
        SRS.state.auth.error = "Configure your Firebase Web App config before signing in.";
        document.getElementById("firebase-config-form")?.classList.remove("hidden");
        updateAuthChrome();
        return;
      }

      const email = document.getElementById("login-email")?.value.trim();
      const password = document.getElementById("login-password")?.value || "";
      const submitBtn = document.getElementById("login-submit-btn");

      SRS.state.auth.error = null;
      updateAuthChrome();
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Signing In...";
      }

      try {
        await SRS.firebase.signIn(email, password);
        document.getElementById("login-password").value = "";
      } catch (err) {
        SRS.state.auth.error = err?.message || "Sign-in failed. Check your email and password.";
        updateAuthChrome();
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = "Sign In with Firebase";
        }
      }
    });

    document.getElementById("sidebar-open-btn")?.addEventListener("click", openSidebar);
    document.getElementById("sidebar-close-btn")?.addEventListener("click", closeSidebar);
    document.getElementById("sidebar-backdrop")?.addEventListener("click", closeSidebar);
    document.getElementById("modal-close-btn")?.addEventListener("click", closeModal);
    document.getElementById("modal-root")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-root") closeModal();
    });

    global.addEventListener("hashchange", () => {
      if (SRS.state.auth.status !== "authenticated" && SRS.state.auth.status !== "sample_preview") {
        return;
      }
      const hashSection = global.location.hash.replace("#", "");
      if (hashSection && SECTION_META[hashSection]) {
        navigateTo(hashSection, false);
      }
    });

    global.addEventListener("pagehide", stopAutoRefresh);
    global.addEventListener("beforeunload", stopAutoRefresh);

    populateFirebaseConfigInputs();

    if (SRS.firebase) {
      SRS.state.auth.status = "checking";
      updateAuthChrome();
      const initResult = await SRS.firebase.init();
      if (initResult.ready) {
        wireFirebaseAuthObserver();
      } else {
        SRS.state.auth = {
          status: "unauthenticated",
          user: null,
          firebaseConfigured: false,
          error: initResult.error || null
        };
        if (!initResult.configured) {
          document.getElementById("firebase-config-form")?.classList.remove("hidden");
        }
        updateAuthChrome();
      }
    } else {
      SRS.state.auth = {
        status: "unauthenticated",
        user: null,
        firebaseConfigured: false,
        error: "Firebase helper module failed to load."
      };
      updateAuthChrome();
    }
  }

  SRS.getAutoRefreshDebugState = function () {
    return {
      intervalMs: AUTO_REFRESH_INTERVAL_MS,
      hasActiveTimer: autoRefreshTimerId !== null,
      isRequestInFlight
    };
  };

  document.addEventListener("DOMContentLoaded", init);
})(window);
