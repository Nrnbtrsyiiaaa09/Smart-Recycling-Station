(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});

  const AUTO_REFRESH_INTERVAL_MS = 20000; // 20 seconds (matches ThingSpeak upload interval)
  let autoRefreshTimerId = null;
  let isRequestInFlight = false;

  const SECTION_META = {
    overview: {
      title: "Overview",
      subtitle: "Smart Recycling Station · Live Demo Summary & Historical Trends"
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
      subtitle: "Bin Fill Warnings, Sensor Diagnostics & System Events"
    },
    "user-management": {
      title: "User Management",
      subtitle: "Operator & Maintenance Directory (Authentication Disabled in Prototype)"
    },
    settings: {
      title: "Settings",
      subtitle: "WeMos D1 R2 ESP8266 Node & ThingSpeak Cloud Preview"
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
    const activeCount = SRS.state.alerts.filter((a) => !a.resolved).length;
    badge.textContent = String(activeCount);
    badge.style.display = activeCount > 0 ? "inline-flex" : "none";
  }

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
    const target = SECTION_META[sectionId] ? sectionId : "overview";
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
      if (telemetry.connectionStatus === "updating" || telemetry.isLoading) {
        chip.classList.add("chip-warning");
        dot.classList.add("dot-amber");
        text.textContent = "Updating";
      } else if (telemetry.connectionStatus === "error") {
        chip.classList.add("chip-danger");
        dot.classList.add("dot-red");
        text.textContent = "Connection Error";
      } else if (telemetry.connectionStatus === "connected" || telemetry.mode === "live") {
        chip.classList.add("chip-soft");
        dot.classList.add("dot-green");
        text.textContent = "Connected";
      } else {
        chip.classList.add("chip-soft");
        dot.classList.add("dot-green");
        text.textContent = "Sample Telemetry";
      }
    }

    if (syncText) {
      if (telemetry.lastSuccessfulUpdateAt) {
        syncText.textContent = `Updated ${telemetry.lastSuccessfulUpdateAt} · Entry #${telemetry.latestEntryId}`;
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
        sidebarCloud.textContent = `ThingSpeak: Connected (#${station.thingspeak.channelId}) · 20s`;
      } else {
        sidebarCloud.textContent = "ThingSpeak: Sample Mode";
      }
    }

    if (settingsBadge) {
      settingsBadge.className = "badge";
      if (telemetry.connectionStatus === "error") {
        settingsBadge.classList.add("badge-red");
      } else if (telemetry.mode === "live") {
        settingsBadge.classList.add("badge-green");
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
    if (isRequestInFlight) {
      return;
    }

    const channelId = SRS.state.station.thingspeak.channelId.trim();
    const readKey = SRS.state.station.thingspeak.readKey.trim();

    if (!channelId) {
      stopAutoRefresh();
      SRS.restoreSampleData("sample", "No ThingSpeak Channel ID configured yet.");
      renderActiveView();
      showToast("Enter a ThingSpeak Channel ID in Settings first.");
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
        results: 100
      });
      SRS.applyThingSpeakData(tsData);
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
        SRS.restoreSampleData("fallback", msg);
        refreshCurrentSectionForTelemetry();
        if (showSuccessToast) {
          showToast("ThingSpeak unavailable. Using Sample Telemetry fallback.");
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
      const data = SRS.state.chartRange === "30c" ? SRS.state.history30c : SRS.state.history7c;
      SRS.renderHistoricalChart("overview-history-chart", data);
    } else if (section === "analytics") {
      if (SRS.state.telemetry.mode === "live") {
        SRS.renderHistoricalChart("analytics-cycle-chart", SRS.state.cycles.cycleChartData);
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

    // Cross-section navigation buttons
    main.querySelectorAll("[data-navigate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        navigateTo(btn.getAttribute("data-navigate"));
      });
    });

    // Bin Monitoring: Simulate disposal event
    main.querySelectorAll("[data-simulate-bin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const binId = btn.getAttribute("data-simulate-bin");
        const bin = SRS.state.bins.find((b) => b.id === binId);
        if (!bin) return;

        bin.count += 1;
        if (typeof bin.fillPercent === "number") {
          bin.fillPercent = Math.min(100, bin.fillPercent + 2);
        }
        if (typeof bin.estimatedKg === "number") {
          bin.estimatedKg = Number((bin.estimatedKg + 0.05).toFixed(2));
        }

        const labels = {
          metal: { item: "Simulated aluminium can detected", sensor: "M18 Inductive + FC-51 IR #1" },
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
        showToast(`Logged 1 item in ${bin.name}`);
      });
    });

    // Bin Monitoring: Mark emptied
    main.querySelectorAll("[data-empty-bin]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const binId = btn.getAttribute("data-empty-bin");
        const bin = SRS.state.bins.find((b) => b.id === binId);
        if (!bin) return;

        bin.fillPercent = 0;
        bin.estimatedKg = 0;
        bin.lastEmptied = "Just now";
        renderActiveView();
        showToast(`${bin.name} reset to 0% fill.`);
      });
    });

    // Analytics: Mock CSV Export
    const exportBtn = document.getElementById("export-csv-btn");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const rows = [["Bin", "Items", "FillPercent", "EstimatedKg"]];
        SRS.state.bins.forEach((b) => rows.push([b.name, b.count, b.fillPercent, b.estimatedKg]));
        const csv = rows.map((r) => r.join(",")).join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "smart-recycling-station-sample.csv";
        link.click();
        URL.revokeObjectURL(url);
        showToast("Sample analytics CSV exported.");
      });
    }

    // Alerts: Filter tabs
    main.querySelectorAll("[data-alert-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        SRS.state.alertFilter = btn.getAttribute("data-alert-filter");
        renderActiveView();
      });
    });

    // Alerts: Acknowledge / Resolve
    main.querySelectorAll("[data-ack-alert]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-ack-alert");
        const alert = SRS.state.alerts.find((a) => a.id === id);
        if (alert) {
          alert.acknowledged = true;
          renderActiveView();
          showToast("Alert acknowledged.");
        }
      });
    });

    main.querySelectorAll("[data-resolve-alert]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-resolve-alert");
        const alert = SRS.state.alerts.find((a) => a.id === id);
        if (alert) {
          alert.resolved = true;
          alert.acknowledged = true;
          renderActiveView();
          showToast("Alert marked as resolved.");
        }
      });
    });

    const ackAllBtn = document.getElementById("ack-all-alerts-btn");
    if (ackAllBtn) {
      ackAllBtn.addEventListener("click", () => {
        SRS.state.alerts.forEach((a) => {
          if (!a.resolved) a.acknowledged = true;
        });
        renderActiveView();
        showToast("All active alerts acknowledged.");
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

    main.querySelectorAll("[data-toggle-user]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-toggle-user");
        const user = SRS.state.users.find((u) => u.id === id);
        if (user) {
          user.status = user.status === "Active" ? "Inactive" : "Active";
          renderActiveView();
          showToast(`Updated ${user.name} status to ${user.status}.`);
        }
      });
    });

    const addUserBtn = document.getElementById("open-add-user-btn");
    if (addUserBtn) {
      addUserBtn.addEventListener("click", () => {
        openModal(
          "Add Team Member (UI Preview)",
          `
            <form id="add-user-form" style="display:flex; flex-direction:column; gap:14px;">
              <div class="form-field">
                <label class="form-label" for="new-user-name">Full Name</label>
                <input id="new-user-name" class="input" type="text" placeholder="e.g. Siti Aishah" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="new-user-email">University Email</label>
                <input id="new-user-email" class="input" type="email" placeholder="name@uitm.edu.my" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="new-user-role">Role</label>
                <select id="new-user-role" class="select">
                  <option value="Operator">Operator</option>
                  <option value="Supervisor">Supervisor</option>
                  <option value="Maintenance">Maintenance</option>
                  <option value="Viewer">Viewer</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>
              <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:6px;">
                <button type="button" class="btn btn-secondary" id="cancel-modal-btn">Cancel</button>
                <button type="submit" class="btn btn-primary">Add Member</button>
              </div>
            </form>
          `
        );

        document.getElementById("cancel-modal-btn")?.addEventListener("click", closeModal);
        document.getElementById("add-user-form")?.addEventListener("submit", (ev) => {
          ev.preventDefault();
          const name = document.getElementById("new-user-name").value.trim();
          const email = document.getElementById("new-user-email").value.trim();
          const role = document.getElementById("new-user-role").value;
          if (!name || !email) return;

          SRS.state.users.unshift({
            id: `USR-${Date.now()}`,
            name,
            email,
            role,
            assignedUnit: "Unit 01 · Engineering Lobby",
            lastActive: "Just added",
            status: "Active"
          });
          closeModal();
          renderActiveView();
          showToast(`${name} added to preview directory.`);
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

    function readSettingsInputs(useLiveFlag) {
      const warnVal = Number(document.getElementById("cfg-warn-fill")?.value) || 75;
      const critVal = Number(document.getElementById("cfg-crit-fill")?.value) || 90;

      if (warnVal >= critVal) {
        showToast("Warning threshold must be lower than Critical threshold.");
        return false;
      }

      SRS.state.station.name = document.getElementById("cfg-station-name").value.trim();
      SRS.state.station.location = document.getElementById("cfg-station-location").value.trim();
      SRS.state.station.sampleIntervalSec = Number(document.getElementById("cfg-interval").value) || 15;
      SRS.state.station.thingspeak.channelId = document.getElementById("cfg-ts-channel").value.trim();
      SRS.state.station.thingspeak.readKey = document.getElementById("cfg-ts-read").value.trim();
      SRS.state.station.thresholds.warningFill = warnVal;
      SRS.state.station.thresholds.criticalFill = critVal;

      SRS.thingspeak.saveConfig({
        channelId: SRS.state.station.thingspeak.channelId,
        readKey: SRS.state.station.thingspeak.readKey,
        useLive: useLiveFlag,
        sampleIntervalSec: SRS.state.station.sampleIntervalSec
      });
      return true;
    }

    const connectTsBtn = document.getElementById("connect-thingspeak-btn");
    if (connectTsBtn) {
      connectTsBtn.addEventListener("click", () => {
        if (!readSettingsInputs(true)) return;
        startAutoRefresh();
        syncThingSpeak(true);
      });
    }

    const sampleModeBtn = document.getElementById("use-sample-mode-btn");
    if (sampleModeBtn) {
      sampleModeBtn.addEventListener("click", () => {
        stopAutoRefresh();
        if (!readSettingsInputs(false)) return;
        SRS.restoreSampleData("sample", null);
        renderActiveView();
        showToast("Switched back to Sample Telemetry mode.");
      });
    }

    const settingsForm = document.getElementById("settings-form");
    if (settingsForm) {
      settingsForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const keepLive = SRS.state.telemetry.mode === "live";
        if (!readSettingsInputs(keepLive)) return;
        if (!SRS.state.station.thingspeak.channelId) {
          stopAutoRefresh();
        }
        showToast("Settings saved in browser.");
      });
    }
  }

  function init() {
    const savedConfig = SRS.thingspeak.loadConfig();
    if (savedConfig) {
      SRS.state.station.thingspeak.channelId = savedConfig.channelId;
      SRS.state.station.thingspeak.readKey = savedConfig.readKey;
      SRS.state.station.sampleIntervalSec = savedConfig.sampleIntervalSec || 15;
    }

    document.querySelectorAll(".nav-link").forEach((link) => {
      link.addEventListener("click", (e) => {
        e.preventDefault();
        navigateTo(link.getAttribute("data-section"));
      });
    });

    document.getElementById("topbar-refresh-btn")?.addEventListener("click", () => {
      if (!SRS.state.station.thingspeak.channelId.trim()) {
        navigateTo("settings");
        showToast("Configure your ThingSpeak Channel ID to sync live data.");
        return;
      }
      SRS.thingspeak.saveConfig({
        channelId: SRS.state.station.thingspeak.channelId,
        readKey: SRS.state.station.thingspeak.readKey,
        useLive: true,
        sampleIntervalSec: SRS.state.station.sampleIntervalSec
      });
      startAutoRefresh();
      syncThingSpeak(true);
    });

    document.getElementById("sidebar-open-btn")?.addEventListener("click", openSidebar);
    document.getElementById("sidebar-close-btn")?.addEventListener("click", closeSidebar);
    document.getElementById("sidebar-backdrop")?.addEventListener("click", closeSidebar);
    document.getElementById("modal-close-btn")?.addEventListener("click", closeModal);
    document.getElementById("modal-root")?.addEventListener("click", (e) => {
      if (e.target.id === "modal-root") closeModal();
    });

    global.addEventListener("hashchange", () => {
      const hashSection = global.location.hash.replace("#", "");
      if (hashSection && SECTION_META[hashSection]) {
        navigateTo(hashSection, false);
      }
    });

    global.addEventListener("pagehide", stopAutoRefresh);
    global.addEventListener("beforeunload", stopAutoRefresh);

    const initialHash = global.location.hash.replace("#", "");
    navigateTo(SECTION_META[initialHash] ? initialHash : "overview", false);

    if (savedConfig && savedConfig.useLive && savedConfig.channelId) {
      startAutoRefresh();
      syncThingSpeak(false);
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
