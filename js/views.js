(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});

  function getCountTargetStatus(count, warningCount, criticalCount, sampleTarget, telemetryState) {
    if (telemetryState === "sample") {
      const safeTarget = sampleTarget > 0 ? sampleTarget : 10;
      if (count >= safeTarget) {
        return {
          label: "Sample Target Met",
          badge: "badge-blue",
          zone: "sample"
        };
      }
      return {
        label: "Sample Count",
        badge: "badge-grey",
        zone: "sample"
      };
    }

    const crit = criticalCount > 0 ? criticalCount : 10;
    const warn = warningCount > 0 ? warningCount : 6;
    const isOutdated = telemetryState === "delayed" || telemetryState === "stale";
    if (count >= crit) {
      return {
        label: isOutdated ? "Last Recorded · Critical" : "Critical Threshold",
        badge: isOutdated ? "badge-orange" : "badge-red",
        zone: "critical"
      };
    }
    if (count >= warn) {
      return {
        label: isOutdated ? "Last Recorded · Warning" : "Warning Threshold",
        badge: "badge-amber",
        zone: "warning"
      };
    }
    return {
      label: isOutdated ? "Last Recorded · Normal" : "Normal Count",
      badge: isOutdated ? "badge-grey" : "badge-green",
      zone: "normal"
    };
  }

  function getTelemetryUiState(telemetry) {
    const isLive = telemetry.mode === "live";

    if (!isLive) {
      const isSample = telemetry.mode === "sample";
      const isError = telemetry.connectionStatus === "error";
      const isConnecting =
        telemetry.mode === "connecting" ||
        telemetry.connectionStatus === "updating" ||
        telemetry.isLoading;

      const state = isError
        ? "error"
        : isSample
          ? "sample"
          : "connecting";

      return {
        isLive: false,
        state,
        isConnecting,
        isConfirmedLive: false,
        isDelayed: false,
        isStale: false,
        isOutdated: false,

        freshness: {
          status: state,
          label: isError
            ? "Connection Error"
            : isSample
              ? "Sample Preview"
              : "Connecting to ThingSpeak",
          ageLabel: isSample ? "Sample" : "Waiting for data",
          badgeClass: isError ? "badge-red" : "badge-amber",
          isStale: false
        },

        connBadgeClass: isError ? "badge-red" : "badge-amber",
        connLabel: isError
          ? "API Error"
          : isSample
            ? "Sample Mode"
            : "Connecting..."
      };
    }

    const freshness = SRS.getTelemetryFreshness
      ? SRS.getTelemetryFreshness(telemetry.latestCreatedAt)
      : {
          status: "live",
          label: "Live",
          ageLabel: "0s ago",
          badgeClass: "badge-green",
          isStale: false
        };

    const isConfirmedLive = freshness.status === "live";
    const isDelayed = freshness.status === "delayed";
    const isStale =
      freshness.status === "stale" ||
      (freshness.status === "unknown" && freshness.isStale);
    const isOutdated = !isConfirmedLive;

    let connBadgeClass = "badge-green";
    let connLabel = "API OK · Live Data";

    if (telemetry.connectionStatus === "error") {
      connBadgeClass = "badge-red";
      connLabel = "API Error";
    } else if (telemetry.connectionStatus === "updating") {
      connBadgeClass = "badge-amber";
      connLabel = "Updating...";
    } else if (isDelayed) {
      connBadgeClass = "badge-amber";
      connLabel = "API OK · Delayed Data";
    } else if (isStale) {
      connBadgeClass = "badge-orange";
      connLabel = "API OK · Stale Data";
    }

    return {
      isLive: true,
      state: isConfirmedLive ? "live" : isDelayed ? "delayed" : "stale",
      isConnecting: false,
      isConfirmedLive,
      isDelayed,
      isStale,
      isOutdated,
      freshness,
      connBadgeClass,
      connLabel
    };
  }

  function formatRoleLabel(role) {
    return String(role || "").toLowerCase() === "admin" ? "Admin" : "Staff";
  }

  function isAdminSession() {
    return SRS.state.auth && SRS.state.auth.status === "authenticated" && SRS.state.auth.user?.role === "admin";
  }

  function isAuthenticatedSession() {
    return SRS.state.auth && SRS.state.auth.status === "authenticated";
  }

  function renderBinBadge(binId) {
    if (binId === "metal") {
      return { bg: "var(--blue-100)", color: "var(--blue-600)", abbr: "M", itemCls: "activity-item--metal" };
    }
    if (binId === "other") {
      return { bg: "var(--green-100)", color: "var(--green-600)", abbr: "R", itemCls: "activity-item--other" };
    }
    return { bg: "var(--grey-100)", color: "var(--grey-700)", abbr: "G", itemCls: "activity-item--general" };
  }

  SRS.renderTelemetryBanner = function () {
    const { telemetry } = SRS.state;
    const esc = SRS.escapeHtml;

    if (telemetry.isLoading && !telemetry.hasLiveData) {
      return `
        <div class="status-banner status-banner-loading" role="status">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="spinner" aria-hidden="true"></span>
            <span><strong>Updating...</strong> Retrieving Fields 1–4 and historical feeds from ThingSpeak.</span>
          </div>
        </div>
      `;
    }

    if (telemetry.error) {
      const retentionNote = telemetry.hasLiveData
        ? `Retaining last retrieved readings (Entry #${esc(telemetry.latestEntryId)}${telemetry.lastSuccessfulUpdateAt ? `, updated at ${esc(telemetry.lastSuccessfulUpdateAt)}` : ""}). Automatically retrying every 20 seconds.`
        : "Displaying Sample Telemetry fallback. Automatically retrying every 20 seconds.";

      return `
        <div class="status-banner status-banner-error" role="alert">
          <div>
            <strong>Connection Error:</strong> ${esc(telemetry.error)}
            <span>${retentionNote}</span>
          </div>
          <div class="filter-group">
            <button class="btn btn-secondary btn-sm" id="banner-retry-ts-btn">Retry Now</button>
            ${isAdminSession() ? '<button class="btn btn-secondary btn-sm" data-navigate="settings">Settings</button>' : ""}
          </div>
        </div>
      `;
    }

    return "";
  };

  SRS.views = {
    overview: function () {
      const m = SRS.getMetrics();
      const { bins, recentActivity, station, chartRange, telemetry, cycles } = SRS.state;
      const esc = SRS.escapeHtml;
      const ui = getTelemetryUiState(telemetry);
      const isLive = ui.isLive;
      const isSample = ui.state === "sample";
      const showKpiValues = isLive || isSample;
      const curCycle = isLive ? cycles.currentCycle : null;
      const daily = telemetry.dailyStats || {
        metal: 0, other: 0, general: 0, total: 0, recyclable: 0,
        recyclingRate: "0", batches: 0, dateLabel: "Today"
      };
      const kpiTotal = isLive ? daily.total : m.totalItems;
      const kpiMetal = isLive ? daily.metal : m.metalCount;
      const kpiOther = isLive ? daily.other : m.otherCount;
      const kpiGeneral = isLive ? daily.general : m.generalCount;
      const kpiRecyclingRate = isLive ? daily.recyclingRate : m.recyclingRate;
      const freshness = ui.freshness;

      const binBarsHtml = bins
        .map((bin) => {
          const st = getCountTargetStatus(bin.count, m.thresholds.warningCount, m.thresholds.criticalCount, bin.sampleTarget, ui.state);
          return `
            <div class="overview-bin-row overview-bin-row--${esc(bin.id)}">
              <div class="overview-bin-meta">
                <span class="bin-dot" style="background:${esc(bin.color)};"></span>
                <div>
                  <div style="font-weight:700; font-size:13px; color:var(--text-primary);">${esc(bin.name)}</div>
                  <div style="font-size:11.5px; color:var(--text-muted);">
                    ${isLive ? `Warn ${m.thresholds.warningCount} · Crit ${m.thresholds.criticalCount} items` : isSample ? `Sample target: ${bin.sampleTarget} items` : "Waiting for live readings"}
                  </div>
                </div>
              </div>
              <div class="overview-bin-count">
                <strong style="font-size:15px; color:var(--text-primary);">
                  ${showKpiValues ? bin.count.toLocaleString() : "—"}
                  ${showKpiValues ? '<span style="font-size:11.5px; font-weight:600; color:var(--text-muted);">items</span>' : ""}
                </strong>
                <span class="badge ${st.badge}">${st.label}</span>
              </div>
            </div>
          `;
        })
        .join("");

      const activityHtml = !isLive && !isSample
        ? `
            <div class="empty-state" style="padding:24px; text-align:center;">
              <strong>${ui.state === "error" ? "No Live Activity Available" : "Waiting for Sensor Data"}</strong>
              <p style="color:var(--text-muted); margin-top:8px;">
                ${ui.state === "error"
                  ? "Recent activity will appear after the ThingSpeak connection is restored."
                  : "Recent activity will appear after the first successful ThingSpeak update."}
              </p>
            </div>
          `
        : recentActivity
            .slice(0, 5)
            .map((item) => {
              const iconStyle = renderBinBadge(item.binId);
              const isMetalEvent = String(item.sensor || "").toLowerCase().includes("metal detected");
              return `
                <div class="activity-item ${iconStyle.itemCls}">
                  <div class="activity-icon" style="background:${iconStyle.bg}; color:${iconStyle.color};">${iconStyle.abbr}</div>
                  <div class="activity-content">
                    <div class="activity-row-top">
                      <div class="activity-title" title="${esc(item.item)}">${esc(item.item)}</div>
                      <span class="activity-time">${esc(item.time)}</span>
                    </div>
                    <div class="activity-row-bottom">
                      <span class="activity-meta">${esc(item.binName)} · ${esc(item.sensor)}</span>
                      ${isMetalEvent ? '<span class="badge badge-blue">Metal Event</span>' : ""}
                    </div>
                  </div>
                </div>
              `;
            })
            .join("");

      const connectionBarHtml = `
        <section class="connection-freshness-bar" aria-label="System Connection and Data Freshness Status">
          <div class="connection-freshness-meta">
            <span class="connection-freshness-title">System Connection &amp; Freshness:</span>
            ${
              isLive
                ? `<span>${
                    telemetry.connectionStatus === "error"
                      ? `ThingSpeak #${esc(station.thingspeak.channelId)} · API request failed`
                      : telemetry.connectionStatus === "updating"
                        ? `ThingSpeak #${esc(station.thingspeak.channelId)} · API request in progress`
                        : `ThingSpeak #${esc(station.thingspeak.channelId)} Reachable${telemetry.lastApiPollAt ? ` (polled ${esc(telemetry.lastApiPollAt)})` : ""}`
                  }</span>
                  <span>·</span>
                  <span>Last Sensor Update: <strong>Entry #${esc(telemetry.latestEntryId)}</strong> (${esc(telemetry.lastSyncedAt || "Unknown")})</span>`
                : isSample
                  ? `<span>Sample Telemetry Mode · Offline demonstration data</span>`
                  : ui.state === "error"
                    ? `<span>ThingSpeak connection failed · No live sensor readings received</span>`
                    : `<span>Connecting to ThingSpeak · Waiting for the first live sensor reading</span>`
            }
          </div>
          <div class="connection-freshness-badges">
            <span class="badge ${ui.connBadgeClass}">${esc(ui.connLabel)}</span>
            ${isLive ? `<span class="badge ${esc(freshness.badgeClass)}">${esc(freshness.label)}</span>` : ""}
          </div>
        </section>
      `;

      let actionCalloutHtml = "";
      if (ui.isConfirmedLive && m.liveAttentionBins.length > 0) {
        const hasCrit = m.liveAttentionBins.some((b) => b.severity === "critical");
        const binSummary = m.liveAttentionBins
          .map((b) => `${esc(b.name)} (${b.count} items ≥ ${b.severity === "critical" ? "Critical" : "Warning"} ${b.threshold})`)
          .join(" · ");
        actionCalloutHtml = `
          <div class="status-banner ${hasCrit ? "status-banner-error" : "status-banner-warning"}" role="alert" style="margin-bottom:20px;">
            <div>
              <strong>Action Required:</strong> ${binSummary}
            </div>
            <div class="filter-group">
              <button class="btn btn-secondary btn-sm" data-navigate="alerts">View Alerts</button>
              <button class="btn btn-soft btn-sm" data-navigate="bin-monitoring">Inspect Bins</button>
            </div>
          </div>
        `;
      } else if (ui.isConfirmedLive && m.activeAlerts > 0) {
        actionCalloutHtml = `
          <div class="notice-banner" style="margin-bottom:20px;">
            <span><strong>${m.activeAlerts} Active Alert(s):</strong> Threshold alerts require staff acknowledgement or resolution.</span>
            <button class="btn btn-secondary btn-sm" data-navigate="alerts">Open Alerts</button>
          </div>
        `;
      } else if (ui.isConfirmedLive) {
        actionCalloutHtml = `
          <div class="notice-banner" style="margin-bottom:20px;">
            <span><strong>All Bins Normal:</strong> Live counts are below the ${m.thresholds.warningCount}-item warning and ${m.thresholds.criticalCount}-item critical thresholds.</span>
            <span class="badge badge-green">Normal Operation</span>
          </div>
        `;
      } else if (isLive && ui.isDelayed) {
        actionCalloutHtml = `
          <div class="status-banner status-banner-warning" role="status" style="margin-bottom:20px;">
            <div>
              <strong>Delayed Sensor Readings (${esc(freshness.ageLabel)}):</strong> Latest ThingSpeak entry (#${esc(telemetry.latestEntryId)}, ${esc(telemetry.lastSyncedAt || "Unknown")}) is older than the 3-minute live window. Current physical bin status cannot be confirmed until uploads resume.
            </div>
            <div class="filter-group">
              ${m.activeAlerts > 0 ? `<button class="btn btn-secondary btn-sm" data-navigate="alerts">View Open Alerts (${m.activeAlerts})</button>` : ""}
              <button class="btn btn-soft btn-sm" data-navigate="analytics">View Analytics</button>
            </div>
          </div>
        `;
      } else if (isLive && ui.isOutdated) {
        actionCalloutHtml = `
          <div class="status-banner status-banner-warning" role="status" style="margin-bottom:20px;">
            <div>
              <strong>Outdated Sensor Readings (Stale · ${esc(freshness.ageLabel)}):</strong> ${
                 telemetry.connectionStatus === "error"
                   ? "The latest ThingSpeak API request failed"
                   : "ThingSpeak API is reachable, but no newer hardware reading has arrived"
               }. Latest entry (#${esc(telemetry.latestEntryId)}, ${esc(telemetry.lastSyncedAt || "Unknown")})
               is stale. Action Required bin warnings are withheld for outdated data; historical analytics remain available.
            </div>
            <div class="filter-group">
              ${m.activeAlerts > 0 ? `<button class="btn btn-secondary btn-sm" data-navigate="alerts">View Open Alerts (${m.activeAlerts})</button>` : ""}
              <button class="btn btn-soft btn-sm" data-navigate="analytics">View Analytics</button>
            </div>
          </div>
        `;
      } else if (isSample) {
        actionCalloutHtml = `
          <div class="notice-banner" style="margin-bottom:20px;">
            <span><strong>Sample Telemetry Preview:</strong> Displaying offline demonstration counts. Live threshold alerts trigger at Warning ≥ ${m.thresholds.warningCount} and Critical ≥ ${m.thresholds.criticalCount} items per uploaded counting batch.</span>
            <span class="badge badge-amber">Sample Mode</span>
          </div>
        `;
      } else if (ui.state === "error") {
        actionCalloutHtml = `
          <div class="status-banner status-banner-warning" role="status" style="margin-bottom:20px;">
            <strong>No live readings available.</strong> Check the ThingSpeak connection and channel settings.
          </div>
        `;
      } else {
        actionCalloutHtml = `
          <div class="notice-banner" style="margin-bottom:20px;">
            <strong>Connecting...</strong> Waiting for the first live sensor readings.
          </div>
        `;
      }

      const kpiScopeBadge = (fieldNum) => {
        if (!isLive) return "";
        if (ui.isConfirmedLive) return `<span class="badge ${fieldNum === 1 ? "badge-blue" : fieldNum === 2 ? "badge-green" : "badge-grey"}">Field ${fieldNum} · Live</span>`;
        if (ui.isDelayed) return `<span class="badge badge-amber">Field ${fieldNum} · Delayed</span>`;
        return `<span class="badge badge-orange">Field ${fieldNum} · Last Recorded</span>`;
      };

      const cycleKpiBadge = !isLive
        ? '<span class="badge badge-green">Sample Preview</span>'
        : `<span class="badge ${ui.isConfirmedLive ? "badge-green" : ui.isDelayed ? "badge-amber" : "badge-orange"}">Today · ${daily.batches} uploaded batches</span>`;

      const rateKpiBadge = !showKpiValues
        ? "Waiting for live readings"
        : isSample
          ? `Sample · ${m.recyclableItems.toLocaleString()} recyclable`
          : `Today · ${(isLive ? daily.recyclable : m.recyclableItems).toLocaleString()} recyclable`;
      return `
        ${connectionBarHtml}
        ${actionCalloutHtml}
        <section class="kpi-grid" aria-label="Key Recycling Metrics">
          <article class="kpi-card kpi-card--total">
            <div class="kpi-top">
              <span class="kpi-label">${isLive ? "Total Items Collected Today" : "Total Items Collected"}</span>
              <div class="kpi-icon kpi-icon-green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
              </div>
            </div>
            <div class="kpi-value">${showKpiValues ? kpiTotal.toLocaleString() : "—"}</div>
            <div class="kpi-meta">${cycleKpiBadge}</div>
          </article>

          <article class="kpi-card kpi-card--metal">
            <div class="kpi-top">
              <span class="kpi-label">${isLive ? "Bin 1 – Metal Today" : "Bin 1 – Metal"}</span>
              <div class="kpi-icon kpi-icon-blue">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/></svg>
              </div>
            </div>
            <div class="kpi-value">${showKpiValues ? kpiMetal.toLocaleString() : "—"}</div>
            <div class="kpi-meta">${isLive ? '<span class="badge badge-blue">Field 3 · Today</span>' : '<span class="badge badge-blue">FC-51 IR #3</span>'}</div>
          </article>

          <article class="kpi-card kpi-card--other">
            <div class="kpi-top">
              <span class="kpi-label">${isLive ? "Bin 2 – Other Recyclables Today" : "Bin 2 – Other Recyclables"}</span>
              <div class="kpi-icon kpi-icon-green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881L7.196 9.5"/><path d="M11 19h8.2a1.83 1.83 0 0 0 1.56-.89L19.53 15"/><path d="M9.34 5.81l1.1-1.89a1.83 1.83 0 0 1 3.1 0l3.94 6.84"/></svg>
              </div>
            </div>
            <div class="kpi-value">${showKpiValues ? kpiOther.toLocaleString() : "—"}</div>
            <div class="kpi-meta">${isLive ? '<span class="badge badge-green">Field 2 · Today</span>' : '<span class="badge badge-green">FC-51 IR #2</span>'}</div>
          </article>

          <article class="kpi-card kpi-card--general">
            <div class="kpi-top">
              <span class="kpi-label">${isLive ? "Bin 3 – General Waste Today" : "Bin 3 – General Waste"}</span>
              <div class="kpi-icon kpi-icon-grey">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
              </div>
            </div>
            <div class="kpi-value">${showKpiValues ? kpiGeneral.toLocaleString() : "—"}</div>
            <div class="kpi-meta">${isLive ? '<span class="badge badge-grey">Field 1 · Today</span>' : '<span class="badge badge-grey">FC-51 IR #1</span>'}</div>
          </article>

          <article class="kpi-card kpi-card--rate">
            <div class="kpi-top">
              <span class="kpi-label">Recycling Rate</span>
              <div class="kpi-icon kpi-icon-orange">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
              </div>
            </div>
            <div class="kpi-value">${showKpiValues ? `${kpiRecyclingRate}%` : "—"}</div>
            <div class="kpi-meta"><span class="badge ${isLive && ui.isDelayed ? "badge-amber" : "badge-orange"}">${rateKpiBadge}</span></div>
          </article>
        </section>

        <section class="overview-main-grid">
          <article class="card card-chart">
            <div class="card-header">
              <div>
                <h2 class="card-title">Counting Period Analytics</h2>
                <p class="card-subtitle">${isLive ? `Final counts from successfully uploaded counting batches${curCycle ? ` (${ui.isConfirmedLive ? `active Batch #${curCycle.cycleNumber}` : `latest Batch #${curCycle.cycleNumber}`} excluded until completed)` : ""}` : "Final accumulated counts across sample counting batches"}</p>
              </div>
              <div class="segmented-control" role="group" aria-label="Chart cycle range">
                <button class="segment-btn ${chartRange === "7c" ? "active" : ""}" data-chart-range="7c">7 Cycles</button>
                <button class="segment-btn ${chartRange === "30c" ? "active" : ""}" data-chart-range="30c">30 Cycles</button>
              </div>
            </div>
            <div id="overview-history-chart" class="chart-box chart-box-fill">
              ${!isLive && !isSample
                ? `<div class="empty-state" style="padding:40px 20px; text-align:center;">
                    <strong>${ui.state === "error" ? "Chart Unavailable" : "Waiting for Live Data"}</strong>
                    <p style="color:var(--text-muted); margin-top:8px;">
                      Historical chart data will appear after ThingSpeak data is received.
                    </p>
                  </div>`
                : ""}
            </div>
            <div class="chart-legend">
              <span class="legend-item"><span class="legend-swatch" style="background:#2786C7;"></span>Bin 1 – Metal</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#168747;"></span>Bin 2 – Other Recyclables</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#87939D;"></span>Bin 3 – General Waste</span>
            </div>
          </article>

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Recent Activity</h2>
                <p class="card-subtitle">${
                  isLive
                    ? (ui.isConfirmedLive
                        ? "Latest ThingSpeak channel feed entries"
                        : ui.isDelayed
                          ? "Last recorded ThingSpeak entries (Delayed)"
                          : "Last recorded ThingSpeak entries (Stale)")
                    : isSample
                      ? "Latest simulated sensor detection events"
                      : "Waiting for live ThingSpeak activity"
                }</p>
              </div>
              <button class="btn btn-soft btn-sm" data-navigate="bin-monitoring">Inspect Bins</button>
            </div>
            <div class="activity-list">${activityHtml}</div>
          </article>
        </section>

        <section class="grid-2">
          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">${curCycle ? `${ui.isConfirmedLive ? "Current 2-Minute Cycle" : ui.isDelayed ? "Latest Recorded Cycle (Delayed)" : "Last Recorded Cycle (Stale)"} (#${curCycle.cycleNumber})` : isLive ? "Last Recorded Counts" : "Bin Item Counts (Sample)"}</h2>
                <p class="card-subtitle">${curCycle ? `${curCycle.readingCount} / ${curCycle.expectedReadings} uploads (${curCycle.progressPercent}%) · ${esc(curCycle.timeWindow)}` : isLive ? "Counts retrieved from ThingSpeak Fields 1–3" : "Sample IR object counts vs. count-based target (Sample mode)"}</p>
              </div>
              <span class="badge ${!isLive ? "badge-amber" : ui.isConfirmedLive ? "badge-green" : ui.isDelayed ? "badge-amber" : "badge-orange"}">${curCycle ? `${ui.isConfirmedLive ? "Current Batch Rate" : "Cycle Rate"}: ${curCycle.recyclingRate}% · ${curCycle.progressPercent}%` : isLive ? `Batch Rate: ${m.recyclingRate}%` : "Sample Data"}</span>
            </div>
            ${
              curCycle
                ? `<div style="margin-bottom:14px;">
                    <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted); margin-bottom:6px;">
                      <span>2-Minute Upload Window Progress</span>
                      <span>${curCycle.readingCount} / ${curCycle.expectedReadings} uploads</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill fill-green" style="width:${curCycle.progressPercent}%;"></div>
                    </div>
                  </div>`
                : ""
            }
            <div class="overview-bin-list">${binBarsHtml}</div>
          </article>

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">IoT Node &amp; Cloud Summary</h2>
                <p class="card-subtitle">${isLive ? "API connection reachability vs. latest ThingSpeak hardware reading" : "Sample Telemetry mode (configure ThingSpeak in Settings)"}</p>
              </div>
              <span class="badge ${ui.connBadgeClass}">${esc(ui.connLabel)}</span>
            </div>
            <div class="bin-stats-grid">
              <div>
                <div class="stat-mini-label">${isLive ? "API Connection Status" : "Main Controller"}</div>
                <div class="stat-mini-value" style="font-size:12.5px;">${isLive ? `ThingSpeak #${esc(station.thingspeak.channelId)} Reachable${telemetry.lastApiPollAt ? ` (polled ${esc(telemetry.lastApiPollAt)})` : ""}` : esc(station.controller)}</div>
              </div>
              <div>
                <div class="stat-mini-label">${isLive ? "Last Sensor Data Update" : "IoT Cloud Target"}</div>
                <div class="stat-mini-value" style="font-size:12.5px;">${isLive ? `Entry #${esc(telemetry.latestEntryId)} · ${esc(telemetry.lastSyncedAt || "Unknown")}` : (station.thingspeak.channelId ? `ThingSpeak (#${esc(station.thingspeak.channelId)})` : "Not Configured")}</div>
              </div>
              <div>
                <div class="stat-mini-label">M18 Inductive Sensor – Detection Count (Field 4)</div>
                <div class="stat-mini-value"><span class="badge ${esc(m.inductiveSensorStatus.badgeClass)}">${esc(m.inductiveSensorStatus.label)}</span></div>
              </div>
              <div>
                <div class="stat-mini-label">${isLive ? "Sensor Data Freshness" : "Wi-Fi Signal / Uptime"}</div>
                <div class="stat-mini-value">${isLive ? `<span class="badge ${esc(freshness.badgeClass)}">${esc(freshness.label)}</span>` : `${esc(station.wifiRssi)} · ${esc(station.uptime)}`}</div>
              </div>
            </div>
          </article>
        </section>

        <section class="card sdg-card" aria-label="SDG 11 Target 11.6 Alignment" style="margin-top:20px;">
          <div class="card-header">
            <div>
              <h2 class="card-title">SDG 11 · Target 11.6 Campus Diversion Impact</h2>
              <p class="card-subtitle">Accumulated source separation across ${isLive ? `${m.sdg.cycleCount} tracked counting batch(es)` : "sample demonstration data"} at ${esc(station.location)} (BIW33803)</p>
            </div>
            <span class="badge ${isLive ? "badge-green" : "badge-amber"}">${isLive ? `Accumulated · ${m.sdg.cycleCount} Tracked Cycle(s)` : "Sample Preview Data"}</span>
          </div>
          <div class="bin-stats-grid">
            <div>
              <div class="stat-mini-label">Accumulated Diversion Rate</div>
              <div class="stat-mini-value">${esc(m.sdg.diversionRate)}% <span style="font-size:12px; color:var(--text-muted); font-weight:500;">(${isLive ? `across ${m.sdg.cycleCount} cycle(s)` : "of sample items"})</span></div>
            </div>
            <div>
              <div class="stat-mini-label">Diverted Recyclables</div>
              <div class="stat-mini-value">${m.sdg.recyclableTotal.toLocaleString()} items <span style="font-size:12px; color:var(--text-muted); font-weight:500;">(Metal ${m.sdg.metalTotal} + Other ${m.sdg.otherTotal})</span></div>
            </div>
            <div>
              <div class="stat-mini-label">General Waste</div>
              <div class="stat-mini-value">${m.sdg.generalTotal.toLocaleString()} items</div>
            </div>
            <div>
              <div class="stat-mini-label">Measurement Basis</div>
              <div class="stat-mini-value" style="font-size:12px;">FC-51 IR item counts &amp; M18 metal detection (no weight/volume estimates)</div>
            </div>
          </div>
        </section>
      `;
    },

    "bin-monitoring": function () {
      const m = SRS.getMetrics();
      const { bins, sensors, station, telemetry } = SRS.state;
      const esc = SRS.escapeHtml;
      const ui = getTelemetryUiState(telemetry);
      const isLive = ui.isLive;
      const isSample = ui.state === "sample";
      const showKpiValues = isLive || isSample;

      const kpiTotal = showKpiValues
        ? m.totalItems.toLocaleString()
        : "—";

      const kpiMetal = showKpiValues
        ? m.metalCount.toLocaleString()
        : "—";

      const kpiOther = showKpiValues
        ? m.otherCount.toLocaleString()
        : "—";

      const kpiGeneral = showKpiValues
        ? m.generalCount.toLocaleString()
        : "—";

      const kpiRate = showKpiValues
        ? `${m.recyclingRate}%`
        : "—";
      const freshness = ui.freshness;

      const binIconMap = {
        metal: {
          cls: "kpi-icon-blue",
          svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/></svg>'
        },
        other: {
          cls: "kpi-icon-green",
          svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881L7.196 9.5"/><path d="M11 19h8.2a1.83 1.83 0 0 0 1.56-.89L19.53 15"/><path d="M9.34 5.81l1.1-1.89a1.83 1.83 0 0 1 3.1 0l3.94 6.84"/></svg>'
        },
        general: {
          cls: "kpi-icon-grey",
          svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>'
        }
      };

      const binCardsHtml = bins
        .map((bin, idx) => {
          const target = isLive ? station.thresholds.criticalCount : bin.sampleTarget;
          const st = getCountTargetStatus(
            bin.count,
            station.thresholds.warningCount,
            station.thresholds.criticalCount,
            bin.sampleTarget,
            ui.state
          );
          const iconInfo = binIconMap[bin.id] || binIconMap.general;
          const sensorBadges = bin.sensors
            .map((s) => `<span class="badge ${bin.id === "metal" ? "badge-blue" : bin.id === "other" ? "badge-green" : "badge-grey"}">${esc(s)}</span>`)
            .join("");
          return `
            <article class="card bin-card bin-card--${esc(bin.id)}">
              <div class="bin-header">
                <div style="display:flex; align-items:flex-start; gap:10px;">
                  <div class="kpi-icon ${iconInfo.cls}" aria-hidden="true">${iconInfo.svg}</div>
                  <div>
                    <h2 class="card-title">${esc(bin.name)}</h2>
                    <p class="card-subtitle">${esc(bin.description)}</p>
                  </div>
                </div>
                <span class="badge ${st.badge}">${st.label}</span>
              </div>

              <div class="bin-count-panel">
                <div class="bin-fill-row" style="margin-bottom:0;">
                  <span class="bin-fill-percent">
                    ${showKpiValues ? bin.count.toLocaleString() : "—"}
                    ${showKpiValues ? '<span style="font-size:13px; font-weight:600; color:var(--text-muted);">items detected</span>' : ""}
                  </span>
                  <span class="card-subtitle">${
                    isLive
                      ? ui.isConfirmedLive
                        ? "Current uploaded batch"
                        : ui.isDelayed
                          ? "Delayed snapshot"
                          : "Last recorded (Stale)"
                      : isSample
                        ? `Sample target: ${target}`
                        : "Waiting for live readings"
                  }</span>
                </div>
                <div class="bin-threshold-pills">
                  ${
                    isLive
                      ? `<span class="threshold-chip ${st.zone === "normal" ? "active-normal" : ""}">Normal &lt; ${station.thresholds.warningCount}</span>
                         <span class="threshold-chip ${st.zone === "warning" ? "active-warning" : ""}">Warn ≥ ${station.thresholds.warningCount}</span>
                         <span class="threshold-chip ${st.zone === "critical" ? "active-critical" : ""}">Crit ≥ ${station.thresholds.criticalCount}</span>`
                      : `<span class="threshold-chip active-normal">IR Beam Event Counter</span>
                         <span class="threshold-chip">Demo Target: ${target} items</span>`
                  }
                </div>
              </div>

              <div class="bin-stats-grid">
                <div>
                  <div class="stat-mini-label">Items Counted</div>
                  <div class="stat-mini-value">${showKpiValues ? bin.count.toLocaleString() : "—"}</div>
                </div>
                <div>
                  <div class="stat-mini-label">${isLive ? "Crit Threshold" : "Count Target"}</div>
                  <div class="stat-mini-value">${target} items</div>
                </div>
                <div>
                  <div class="stat-mini-label">Telemetry Source</div>
                  <div class="stat-mini-value" style="font-size:12px;">${isLive ? `ThingSpeak Field ${idx + 1}` : "Sample Data"}</div>
                </div>
                <div>
                  <div class="stat-mini-label">${isLive ? "Latest Reading" : "Sample Action"}</div>
                  <div>
                    ${
                      isLive
                        ? `<span class="stat-mini-value" style="font-size:12px;">${esc(bin.lastUpdatedLabel)}</span>`
                        : `<button class="btn btn-soft btn-sm" data-empty-bin="${esc(bin.id)}">Reset Count</button>`
                    }
                  </div>
                </div>
              </div>

              <div>
                <div class="stat-mini-label" style="margin-bottom:6px;">Assigned Hardware Sensors</div>
                <div class="sensor-tags">${sensorBadges}</div>
              </div>
            </article>
          `;
        })
        .join("");

      const sensorRowsHtml = sensors
        .map((s) => {
          const sensorHealth = ui.isConfirmedLive
            ? s.health
            : isSample
              ? "Sample Data"
              : isLive
                ? "Last recorded"
                : "Not verified";

          const sensorReading = showKpiValues
            ? s.reading
            : "Waiting for data";

          const badgeCls = ui.isConfirmedLive
            ? (s.health === "Healthy" ? "badge-green" : "badge-amber")
            : "badge-grey";

          return `
            <tr>
              <td><strong>${esc(s.name)}</strong><div class="form-hint">${esc(s.model)}</div></td>
              <td><code>${esc(s.pin)}</code></td>
              <td>${esc(s.assignedBin)}</td>
              <td>${esc(s.role)}</td>
              <td>${esc(sensorReading)}</td>
              <td><span class="badge ${badgeCls}">${esc(sensorHealth)}</span></td>
            </tr>
          `;
        })
        .join("");

      const topBannerHtml = ui.isConfirmedLive
        ? `<div class="notice-banner">
            <span><strong>Live ThingSpeak Mode:</strong> Displaying the latest successful counting batch (firmware upload interval: 120s; dashboard checks every 20s).</span>
            <span class="badge badge-green">Live Hardware Feed</span>
          </div>`
        : ui.isDelayed
          ? `<div class="status-banner status-banner-warning" role="status">
              <span><strong>Delayed Hardware Feed (${esc(freshness.ageLabel)}):</strong> Last ThingSpeak upload received at ${esc(telemetry.lastSyncedAt || "Unknown")} (Entry #${esc(telemetry.latestEntryId)}). Readings may not reflect current physical bin state.</span>
              <span class="badge badge-amber">${esc(freshness.label)}</span>
            </div>`
          : isLive
            ? `<div class="status-banner status-banner-warning" role="status">
                <span><strong>Stale Hardware Feed (${esc(freshness.ageLabel)}):</strong> Displaying last recorded Entry #${esc(telemetry.latestEntryId)} from ${esc(telemetry.lastSyncedAt || "Unknown")}. Live bin state cannot be confirmed until new hardware uploads arrive.</span>
                <span class="badge badge-orange">${esc(freshness.label)}</span>
              </div>`
            : isSample
            ? `<div class="notice-banner">
                <span><strong>Sample Demo Controls:</strong> Simulate item detection using offline demonstration data.</span>
                <div class="filter-group">
                  <button class="btn btn-secondary btn-sm" data-simulate-bin="metal">+ Metal Item</button>
                  <button class="btn btn-secondary btn-sm" data-simulate-bin="other">+ Other Recyclable</button>
                  <button class="btn btn-secondary btn-sm" data-simulate-bin="general">+ General Waste</button>
                </div>
              </div>`
            : `<div class="status-banner status-banner-warning" role="status">
                <strong>${ui.state === "error" ? "No live sensor readings available." : "Connecting to ThingSpeak..."}</strong>
                <span>${ui.state === "error" ? "Check your channel settings and connection." : "Waiting for the first live sensor reading."}</span>
              </div>`;

      return `
        ${topBannerHtml}

        <section class="grid-3">${binCardsHtml}</section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Controller &amp; Sensor Diagnostics</h2>
              <p class="card-subtitle">WeMos D1 R2 ESP8266 GPIO mapping for 3x FC-51 IR sensors and 1x M18 inductive sensor</p>
            </div>
            <span class="badge ${isLive ? esc(freshness.badgeClass) : "badge-green"}">${isLive ? `API OK · ${esc(freshness.label)}` : `Polling: Every ${station.sampleIntervalSec}s (Mock)`}</span>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Sensor</th>
                  <th>ESP8266 Pin</th>
                  <th>Monitored Bin</th>
                  <th>Function</th>
                  <th>${isLive ? "ThingSpeak Reading" : "Sample State"}</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>${sensorRowsHtml}</tbody>
            </table>
          </div>
        </section>
      `;
    },

    analytics: function () {
      const m = SRS.getMetrics();
      const { bins, hourlyActivity, telemetry, cycles, rawChartWindow } = SRS.state;
      const esc = SRS.escapeHtml;
      const ui = getTelemetryUiState(telemetry);
      const isLive = ui.isLive;
      const completed = cycles.completedCycles || [];
      const curCycle = cycles.currentCycle;
      const allCyclesNewestFirst = [...(cycles.allCycles || [])].reverse();
      const rawFeeds = isLive ? (telemetry.rawFeeds || []) : [];
      const dailyHistory = isLive ? (telemetry.dailyHistory || []) : [];
      const currentSession = isLive ? telemetry.currentSession : null;
      const sessionTotals = isLive ? (telemetry.sessionTotals || null) : null;
      const sessionHistory = isLive ? (telemetry.sessionHistory || []) : [];
      const latestRaw = rawFeeds.length > 0 ? rawFeeds[rawFeeds.length - 1] : null;
      const freshness = ui.freshness;
      const bin1Share = m.totalItems > 0 ? ((m.metalCount / m.totalItems) * 100).toFixed(1) : "0";
      const observedDays = 7;
      const avgDaily = Math.round(m.totalItems / observedDays);
      const completedAvg =
        completed.length > 0
          ? (completed.reduce((sum, c) => sum + c.total, 0) / completed.length).toFixed(1)
          : String(m.totalItems);
      const peakHourObj = hourlyActivity.reduce(
        (best, cur) => (cur.count > best.count ? cur : best),
        hourlyActivity[0] || { hour: "—", count: 0 }
      );

      const legendRows = bins
        .map((b) => {
          const pct = m.totalItems > 0 ? ((b.count / m.totalItems) * 100).toFixed(1) : "0";
          return `
            <div class="donut-legend-row">
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="legend-swatch" style="background:${b.color};"></span>
                <span style="font-weight:600; font-size:13px;">${esc(b.name)}</span>
              </div>
              <div style="text-align:right;">
                <div style="font-weight:700;">${pct}%</div>
                <div style="font-size:11px; color:var(--text-muted);">${b.count} items</div>
              </div>
            </div>
          `;
        })
        .join("");

      const cycleRowsHtml =
        allCyclesNewestFirst.length === 0
          ? `<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:24px;">Connect ThingSpeak in Settings to view uploaded counting batch records.</td></tr>`
          : allCyclesNewestFirst
              .map((c) => {
                const statusBadge = c.isCompleted ? "badge-green" : "badge-teal";
                return `
                  <tr>
                    <td><strong>Batch #${c.cycleNumber}</strong></td>
                    <td><span class="badge ${statusBadge}">${esc(c.status)}</span></td>
                    <td>${esc(c.timeWindow)}<div class="form-hint">${c.readingCount} uploads · Entries #${c.startEntryId}–#${c.endEntryId}</div></td>
                    <td>${c.metal}</td>
                    <td>${c.other}</td>
                    <td>${c.general}</td>
                    <td><strong>${c.total}</strong></td>
                    <td><span class="badge badge-slate">${c.recyclingRate}%</span></td>
                  </tr>
                `;
              })
              .join("");

      return `
        <section class="kpi-grid kpi-grid-4">
          <article class="kpi-card">
            <div class="kpi-label">${isLive ? "Uploaded Batches" : "Avg. Daily Throughput"}</div>
            <div class="kpi-value">${isLive ? completed.length : avgDaily}</div>
            <div class="kpi-meta"><span>${isLive && curCycle ? `${ui.isConfirmedLive ? "Active" : ui.isDelayed ? "Delayed" : "Last Recorded"}: Batch #${curCycle.cycleNumber} (${curCycle.progressPercent}%)` : "items / uploaded batch"}</span></div>
          </article>
          <article class="kpi-card">
            <div class="kpi-label">${isLive ? "Avg. Items / Uploaded Batch" : "Bin 1 – Metal Share"}</div>
            <div class="kpi-value">${isLive ? completedAvg : `${bin1Share}%`}</div>
            <div class="kpi-meta"><span>${isLive ? `${ui.isConfirmedLive ? "Current" : ui.isDelayed ? "Delayed" : "Latest recorded"} cycle metal share: ${bin1Share}%` : "Sorted via M18 Inductive Sensor"}</span></div>
          </article>
          <article class="kpi-card">
            <div class="kpi-label">Recyclable Items</div>
            <div class="kpi-value">${m.recyclableItems.toLocaleString()}</div>
            <div class="kpi-meta"><span>${!isLive ? "Bin 1 + Bin 2 (Sample)" : ui.isConfirmedLive ? "Bin 1 + Bin 2 (current cycle)" : ui.isDelayed ? "Bin 1 + Bin 2 (delayed cycle)" : "Bin 1 + Bin 2 (last recorded cycle)"}</span></div>
          </article>
          <article class="kpi-card">
            <div class="kpi-label">${!isLive ? "Sample Recycling Rate" : ui.isConfirmedLive ? "Current Batch Recycling Rate" : ui.isDelayed ? "Latest Cycle Rate (Delayed)" : "Last Recorded Cycle Rate"}</div>
            <div class="kpi-value">${m.recyclingRate}%</div>
            <div class="kpi-meta"><span>${isLive && curCycle ? `Batch #${curCycle.cycleNumber}${ui.isOutdated ? ` (${ui.isDelayed ? "Delayed" : "Stale"})` : ""} · (Metal + Other Recyclables) / Total` : "(Metal + Other Recyclables) / Total × 100"}</span></div>
          </article>
        </section>

        ${
          isLive
            ? `<section class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">Daily Collection History</h2>
                    <p class="card-subtitle">Daily totals grouped from successful ThingSpeak uploads · up to the latest 30 days fetched</p>
                  </div>
                  <span class="badge badge-green">${dailyHistory.length} Day(s)</span>
                </div>
                <div class="table-responsive">
                  <table class="data-table">
                    <thead><tr><th>Date</th><th>Bin 1 – Metal</th><th>Bin 2 – Other</th><th>Bin 3 – General</th><th>Total Items</th><th>Recycling Rate</th><th>Uploads</th></tr></thead>
                    <tbody>
                      ${dailyHistory.length ? dailyHistory.map((day) => `
                        <tr><td><strong>${esc(day.dateLabel)}</strong></td><td>${day.metal.toLocaleString()}</td><td>${day.other.toLocaleString()}</td><td>${day.general.toLocaleString()}</td><td><strong>${day.total.toLocaleString()}</strong></td><td><span class="badge badge-slate">${day.recyclingRate}%</span></td><td>${day.batches}</td></tr>
                      `).join("") : `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:24px;">No daily records available yet.</td></tr>`}
                    </tbody>
                  </table>
                </div>
              </section>`
            : ""
        }
        ${
          isLive
            ? `<section class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">Current Recycling Session</h2>
                    <p class="card-subtitle">Automatically starts when a cleared ThingSpeak channel begins a new entry sequence</p>
                  </div>
                  <span class="badge badge-green">${currentSession ? esc(currentSession.status || "Active") : "Session unavailable"}</span>
                </div>
                <div class="kpi-grid kpi-grid-4">
                  <article class="kpi-card"><div class="kpi-label">Session Items</div><div class="kpi-value">${sessionTotals ? Number(sessionTotals.total || 0).toLocaleString() : "—"}</div><div class="kpi-meta">Since session started</div></article>
                  <article class="kpi-card"><div class="kpi-label">Metal</div><div class="kpi-value">${sessionTotals ? Number(sessionTotals.metal || 0).toLocaleString() : "—"}</div><div class="kpi-meta">Bin 1</div></article>
                  <article class="kpi-card"><div class="kpi-label">Other Recyclables</div><div class="kpi-value">${sessionTotals ? Number(sessionTotals.other || 0).toLocaleString() : "—"}</div><div class="kpi-meta">Bin 2</div></article>
                  <article class="kpi-card"><div class="kpi-label">General Waste</div><div class="kpi-value">${sessionTotals ? Number(sessionTotals.general || 0).toLocaleString() : "—"}</div><div class="kpi-meta">Bin 3</div></article>
                </div>
                <p class="card-subtitle">Started: ${currentSession && currentSession.startAtMs ? esc(new Date(currentSession.startAtMs).toLocaleString()) : "Waiting for first entry"} · Uploaded batches: ${sessionTotals ? Number(sessionTotals.batches || 0) : 0} · Recycling rate: ${sessionTotals ? sessionTotals.recyclingRate : "0"}%</p>
              </section>
              <section class="card">
                <div class="card-header"><div><h2 class="card-title">Session History</h2><p class="card-subtitle">Previous sessions are retained in Firestore when ThingSpeak is cleared.</p></div><span class="badge badge-blue">${sessionHistory.length} Session(s)</span></div>
                <div class="table-responsive"><table class="data-table">
                  <thead><tr><th>Session</th><th>Started</th><th>Last Entry</th><th>Metal</th><th>Other</th><th>General</th><th>Total</th><th>Batches</th><th>Status</th></tr></thead>
                  <tbody>${sessionHistory.length ? sessionHistory.map((session, index) => {
                    const st = session.totals || {};
                    const startLabel = session.startAtMs ? new Date(session.startAtMs).toLocaleString() : "—";
                    const endLabel = session.endAtMs ? new Date(session.endAtMs).toLocaleString() : "—";
                    return `<tr><td><strong>Session ${sessionHistory.length - index}</strong></td><td>${esc(startLabel)}</td><td>${esc(endLabel)}</td><td>${Number(st.metal || 0).toLocaleString()}</td><td>${Number(st.other || 0).toLocaleString()}</td><td>${Number(st.general || 0).toLocaleString()}</td><td><strong>${Number(st.total || 0).toLocaleString()}</strong></td><td>${Number(st.batches || 0)}</td><td><span class="badge ${session.status === "active" ? "badge-green" : "badge-slate"}">${esc(session.status || "Completed")}</span></td></tr>`;
                  }).join("") : `<tr><td colspan="9" style="text-align:center; color:var(--text-muted); padding:24px;">No session history available yet.</td></tr>`}</tbody>
                </table></div>
              </section>`
            : ""
        }
        ${
          isLive
            ? `<section class="card card-chart">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">Counting Batch Comparison</h2>
                    <p class="card-subtitle">Final counts from successful firmware uploads${curCycle ? ` (Batch #${curCycle.cycleNumber} ${ui.isConfirmedLive ? "in progress" : "incomplete"})` : ""}</p>
                  </div>
                  <span class="badge ${ui.isConfirmedLive ? "badge-green" : ui.isDelayed ? "badge-amber" : "badge-orange"}">${completed.length} Completed${curCycle ? ` · Batch #${curCycle.cycleNumber} ${ui.isConfirmedLive ? "Active" : ui.isDelayed ? "Delayed" : "Last Recorded"}` : ""}</span>
                </div>
                <div id="analytics-cycle-chart" class="chart-box chart-box-fill"></div>
                <div class="chart-legend">
                  <span class="legend-item"><span class="legend-swatch" style="background:#2786C7;"></span>Bin 1 – Metal</span>
                  <span class="legend-item"><span class="legend-swatch" style="background:#168747;"></span>Bin 2 – Other Recyclables</span>
                  <span class="legend-item"><span class="legend-swatch" style="background:#87939D;"></span>Bin 3 – General Waste</span>
                </div>
              </section>`
            : ""
        }

        <section class="card" aria-label="Live Sensor Readings">
          <div class="card-header">
            <div>
              <h2 class="card-title">${isLive && ui.isOutdated ? "Last Recorded Sensor Readings (ThingSpeak Feed)" : "Live Sensor Readings (Raw ThingSpeak Feed Data)"}</h2>
              <p class="card-subtitle">${isLive && ui.isOutdated ? `Showing last recorded ThingSpeak Fields 1–4 archive (${ui.isDelayed ? "Delayed" : "Stale"} · ${esc(freshness.ageLabel)}), separate from uploaded counting batch totals` : "Latest unprocessed ThingSpeak Fields 1–4 readings over time, separate from uploaded counting batch totals"}</p>
            </div>
            <div class="filter-group" style="align-items:center;">
              <span class="badge ${isLive ? esc(freshness.badgeClass) : "badge-amber"}">
                ${isLive ? `API OK · ${esc(freshness.label)}` : "Live ThingSpeak Required"}
              </span>
              ${
                isLive && rawFeeds.length > 30
                  ? `<div class="segmented-control" role="group" aria-label="Raw feed range">
                       <button class="segment-btn ${rawChartWindow === "30f" ? "active" : ""}" data-raw-range="30f">Last 30</button>
                       <button class="segment-btn ${rawChartWindow === "all" ? "active" : ""}" data-raw-range="all">All (${rawFeeds.length})</button>
                     </div>`
                  : ""
              }
            </div>
          </div>

          <div class="raw-scope-note">
            <strong>Counting Batch Note:</strong> The ESP8266 uploads item counts every 120 seconds. Counters reset only after a successful ThingSpeak upload; if an upload fails, counts are retained for the next attempt. Each successful entry represents one uploaded counting batch.
            ${isLive && latestRaw ? ` · <strong>Latest Entry #${esc(latestRaw.entry_id)}</strong> recorded <strong>${esc(telemetry.lastSyncedAt)}</strong>${ui.isOutdated ? ` (<strong style="color:${ui.isStale ? "#9a3412" : "#92400e"};">${ui.isDelayed ? "Delayed" : "Stale"}: ${esc(freshness.ageLabel)}</strong>)` : ""}.` : ""}
          </div>

          <div class="raw-fields-grid">
            <article class="raw-field-card raw-field-card--metal">
              <div class="raw-field-top">
                <span class="raw-field-tag">Field 1</span>
                <span class="badge ${isLive ? esc(freshness.badgeClass) : "badge-grey"}">${isLive ? esc(freshness.label) : "Standby"}</span>
              </div>
              <div class="raw-field-value">${latestRaw ? latestRaw.field1 : "—"}</div>
              <div class="raw-field-name">Bin 3 – General Waste (FC-51 IR)</div>
              <div class="raw-field-meta">${latestRaw ? `Entry #${esc(latestRaw.entry_id)} · ${esc(telemetry.lastSyncedAt)}` : "Connect Live ThingSpeak"}</div>
            </article>

            <article class="raw-field-card raw-field-card--other">
              <div class="raw-field-top">
                <span class="raw-field-tag">Field 2</span>
                <span class="badge ${isLive ? esc(freshness.badgeClass) : "badge-grey"}">${isLive ? esc(freshness.label) : "Standby"}</span>
              </div>
              <div class="raw-field-value">${latestRaw ? latestRaw.field2 : "—"}</div>
              <div class="raw-field-name">Bin 2 – Other Recyclables (FC-51 IR)</div>
              <div class="raw-field-meta">${latestRaw ? `Entry #${esc(latestRaw.entry_id)} · ${esc(telemetry.lastSyncedAt)}` : "Connect Live ThingSpeak"}</div>
            </article>

            <article class="raw-field-card raw-field-card--general">
              <div class="raw-field-top">
                <span class="raw-field-tag">Field 3</span>
                <span class="badge ${isLive ? esc(freshness.badgeClass) : "badge-grey"}">${isLive ? esc(freshness.label) : "Standby"}</span>
              </div>
              <div class="raw-field-value">${latestRaw ? latestRaw.field3 : "—"}</div>
              <div class="raw-field-name">Bin 1 – Metal (FC-51 IR)</div>
              <div class="raw-field-meta">${latestRaw ? `Entry #${esc(latestRaw.entry_id)} · ${esc(telemetry.lastSyncedAt)}` : "Connect Live ThingSpeak"}</div>
            </article>

            <article class="raw-field-card raw-field-card--inductive">
              <div class="raw-field-top">
                <span class="raw-field-tag">Field 4</span>
                <span class="badge ${isLive ? esc(freshness.badgeClass) : "badge-grey"}">${isLive ? esc(freshness.label) : "Standby"}</span>
              </div>
              <div class="raw-field-value" style="font-size:17px;">${latestRaw && latestRaw.field4Status ? esc(latestRaw.field4Status.raw || "0") : "—"}</div>
              <div class="raw-field-name">M18 Inductive Sensor – Detection Count</div>
              <div class="raw-field-meta">${latestRaw ? "Detection events in the uploaded counting batch" : "Connect Live ThingSpeak"}</div>
            </article>
          </div>

          <div id="analytics-raw-line-chart" class="chart-box"></div>
          <div class="chart-legend">
            <span class="legend-item"><span class="legend-line" style="background:#2786C7;"></span>Field 1 · Bin 3 – General Waste</span>
            <span class="legend-item"><span class="legend-line" style="background:#168747;"></span>Field 2 · Other Recyclables</span>
            <span class="legend-item"><span class="legend-line" style="background:#87939D;"></span>Field 3 · Bin 1 – Metal</span>
            <span class="legend-item"><span class="legend-line" style="background:#E66B42;"></span>Field 4 · M18 Inductive Detection Count</span>
          </div>
        </section>

        <section class="grid-2">
          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Waste Composition Share</h2>
                <p class="card-subtitle">${!isLive ? "Distribution across the 3 waste streams" : ui.isConfirmedLive ? "Current uploaded batch distribution" : ui.isDelayed ? "Latest recorded cycle distribution (Delayed)" : "Last recorded cycle distribution (Stale)"}</p>
              </div>
              <button class="btn btn-secondary btn-sm" id="export-csv-btn">${isLive ? "Export ThingSpeak CSV" : "Export Sample CSV"}</button>
            </div>
            <div class="donut-layout">
              <div id="analytics-donut-chart"></div>
              <div class="donut-legend-list">${legendRows}</div>
            </div>
          </article>

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Peak Disposal Hours</h2>
                <p class="card-subtitle">${isLive ? "Feed timestamps from ThingSpeak channel" : "Campus foot-traffic collection pattern (sample day)"}</p>
              </div>
              <span class="badge badge-green">Peak: ${esc(peakHourObj.hour)}</span>
            </div>
            <div id="analytics-hourly-chart" class="chart-box"></div>
          </article>
        </section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Completed Cycles History</h2>
              <p class="card-subtitle">Each successful ThingSpeak upload is one completed counting batch</p>
            </div>
            <span class="badge ${!isLive ? "badge-amber" : ui.isConfirmedLive ? "badge-green" : ui.isDelayed ? "badge-amber" : "badge-orange"}">${isLive ? `${allCyclesNewestFirst.length} Cycle(s) Recorded${ui.isOutdated ? " · Historical" : ""}` : "Live ThingSpeak Only"}</span>
          </div>
          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Cycle</th>
                  <th>Status</th>
                  <th>Time Window</th>
                  <th>Bin 1 – Metal</th>
                  <th>Bin 2 – Other</th>
                  <th>Bin 3 – General</th>
                  <th>Total</th>
                  <th>Recycling Rate</th>
                </tr>
              </thead>
              <tbody>${cycleRowsHtml}</tbody>
            </table>
          </div>
        </section>
      `;
    },

    alerts: function () {
      const { alertFilter, station, telemetry } = SRS.state;
      const alerts = SRS.getVisibleAlerts();
      const esc = SRS.escapeHtml;
      const isAuth = isAuthenticatedSession();
      const isAdmin = isAdminSession();

      const filtered = alerts.filter((a) => {
        if (alertFilter === "all") return true;
        if (alertFilter === "resolved") return a.resolved;
        return !a.resolved && a.severity === alertFilter;
      });

      const activeAlertsCount = alerts.filter((a) => !a.resolved).length;
      const showAllNormalEmpty = activeAlertsCount === 0 && alertFilter !== "resolved";
      const listHtml =
        filtered.length === 0
          ? `<div class="card empty-state-card" role="status">
               <div class="empty-state-icon" aria-hidden="true">
                 <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                   <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                   <path d="m9 12 2 2 4-4"/>
                 </svg>
               </div>
               <div class="empty-state-title">${showAllNormalEmpty ? "No active alerts at the moment." : `No ${isAuth ? "live Firestore" : "sample"} alerts match the selected filter.`}</div>
               <p class="empty-state-subtitle">Active threshold configuration: Warning ≥ ${station.thresholds.warningCount} items · Critical ≥ ${station.thresholds.criticalCount} items per uploaded counting batch.</p>
             </div>`
          : filtered
              .map((a) => {
                const badgeMap = {
                  critical: { cls: "badge-red", label: "Critical" },
                  warning: { cls: "badge-amber", label: "Warning" },
                  info: { cls: "badge-green", label: "Info" }
                };
                const b = badgeMap[a.severity] || badgeMap.info;
                const auditMeta = [
                  a.binName || a.source || "Station",
                  a.timestamp || a.time || "",
                  a.acknowledgedBy ? `Ack by ${a.acknowledgedBy}` : "",
                  a.resolvedBy ? `Resolved by ${a.resolvedBy}` : ""
                ]
                  .filter(Boolean)
                  .join(" · ");

                return `
                  <article class="alert-item severity-${esc(a.severity)} ${a.resolved ? "resolved" : ""}">
                    <div style="display:flex; flex-direction:column; gap:6px;">
                      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span class="badge ${b.cls}">${b.label}</span>
                        <span class="badge ${a.source === "live" ? "badge-green" : "badge-slate"}">${a.source === "live" ? "Live ThingSpeak" : "Sample"}</span>
                        ${a.resolved ? '<span class="badge badge-green">Resolved</span>' : ""}
                        ${!a.resolved && a.acknowledged ? '<span class="badge badge-blue">Acknowledged</span>' : ""}
                        <strong style="font-size:14px;">${esc(a.title)}</strong>
                      </div>
                      <p style="color:var(--text-secondary); font-size:13px;">${esc(a.message)}</p>
                      <div class="form-hint">${esc(auditMeta)}</div>
                    </div>
                    <div class="alert-actions">
                      ${
                        !a.resolved && !a.acknowledged
                          ? `<button class="btn btn-secondary btn-sm" data-ack-alert="${esc(a.id)}">Acknowledge</button>`
                          : ""
                      }
                      ${
                        !a.resolved
                          ? `<button class="btn btn-soft btn-sm" data-resolve-alert="${esc(a.id)}">Mark Resolved</button>`
                          : ""
                      }
                      ${
                        isAuth && isAdmin
                          ? `<button class="btn btn-secondary btn-sm" data-delete-alert="${esc(a.id)}">Delete</button>`
                          : ""
                      }
                    </div>
                  </article>
                `;
              })
              .join("");

      const filterBtns = [
        { id: "all", label: "All" },
        { id: "critical", label: "Critical" },
        { id: "warning", label: "Warning" },
        { id: "info", label: "Info" },
        { id: "resolved", label: "Resolved" }
      ]
        .map(
          (f) =>
            `<button class="segment-btn ${alertFilter === f.id ? "active" : ""}" data-alert-filter="${f.id}">${f.label}</button>`
        )
        .join("");

      const sourceNotice = isAuth
        ? `<div class="notice-banner" style="margin-bottom:16px;">
             <span><strong>Live Firestore Alerts:</strong> Automatically logged when live ThingSpeak Fields 1–3 reach Warning (≥ ${station.thresholds.warningCount} items) or Critical (≥ ${station.thresholds.criticalCount} items).${telemetry.mode !== "live" ? " Sample telemetry does not generate live Firestore alerts." : ""}</span>
             <span class="badge badge-green">${isAdmin ? "Admin · Full Control" : "Staff · Ack / Resolve"}</span>
           </div>`
        : `<div class="notice-banner" style="margin-bottom:16px;">
             <span><strong>Sample Telemetry Alerts (Offline Preview):</strong> Simulated alerts shown for preview only and kept separate from Firestore live alerts.</span>
             <span class="badge badge-amber">Sample Mode</span>
           </div>`;

      return `
        ${sourceNotice}
        <div class="toolbar">
          <div class="segmented-control" role="group" aria-label="Alert severity filter">${filterBtns}</div>
          <button class="btn btn-secondary btn-sm" id="ack-all-alerts-btn">Acknowledge All Active</button>
        </div>
        <section class="alert-list">${listHtml}</section>
      `;
    },

    "user-management": function () {
      const { users, userSearch, userRoleFilter, auth } = SRS.state;
      const esc = SRS.escapeHtml;
      const isAuth = isAuthenticatedSession();
      const isAdmin = isAdminSession();

      if (isAuth && !isAdmin) {
        return `
          <section class="card" style="max-width:640px;">
            <div class="card-header">
              <div>
                <h2 class="card-title">Admin Access Required</h2>
                <p class="card-subtitle">User Management is restricted to Administrator accounts.</p>
              </div>
              <span class="badge badge-amber">Staff Role</span>
            </div>
            <p style="font-size:14px; color:var(--text-secondary); margin-bottom:16px;">
              Staff accounts can view live station metrics, monitor bins, inspect analytics, and acknowledge or resolve threshold alerts. Contact an Admin to manage user roles or account status.
            </p>
            <button class="btn btn-primary btn-sm" data-navigate="overview">Return to Overview</button>
          </section>
        `;
      }

      const currentUid = auth.user?.uid || "";

      const filtered = users.filter((u) => {
        const normalizedRole = String(u.role || "").toLowerCase();
        const matchesRole = userRoleFilter === "all" || normalizedRole === userRoleFilter;
        const q = userSearch.trim().toLowerCase();
        const matchesQuery =
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          normalizedRole.includes(q);
        return matchesRole && matchesQuery;
      });

      const rowsHtml =
        filtered.length === 0
          ? `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:24px;">No team members found.</td></tr>`
          : filtered
              .map((u) => {
                const rowId = u.uid || u.id;
                const roleLower = String(u.role || "staff").toLowerCase();
                const statusLower = String(u.status || "active").toLowerCase();
                const isSelf = isAuth && currentUid && rowId === currentUid;
                const roleBadge = roleLower === "admin" ? "badge-green" : "badge-teal";
                const statusBadge = statusLower === "active" ? "badge-green" : "badge-slate";

                return `
                  <tr>
                    <td>
                      <strong>${esc(u.name)}</strong>${isSelf ? ' <span class="badge badge-slate">You</span>' : ""}
                      <div class="form-hint">${esc(u.email)}</div>
                    </td>
                    <td>
                      ${
                        isAuth && !isSelf
                          ? `<select class="select" data-user-role-select="${esc(rowId)}" aria-label="Role for ${esc(u.name)}" style="min-width:110px;">
                               <option value="admin" ${roleLower === "admin" ? "selected" : ""}>Admin</option>
                               <option value="staff" ${roleLower === "staff" ? "selected" : ""}>Staff</option>
                             </select>`
                          : `<span class="badge ${roleBadge}">${formatRoleLabel(roleLower)}</span>`
                      }
                    </td>
                    <td>${esc(u.department || u.assignedUnit || "UTHM Campus")}</td>
                    <td>${esc(u.lastActive || "Active")}</td>
                    <td><span class="badge ${statusBadge}">${statusLower === "active" ? "Active" : "Inactive"}</span></td>
                    <td>
                      ${
                        isSelf
                          ? `<span class="form-hint">Protected (Self)</span>`
                          : `<button class="btn btn-secondary btn-sm" data-toggle-user="${esc(rowId)}">
                               ${statusLower === "active" ? "Set Inactive" : "Activate"}
                             </button>`
                      }
                    </td>
                  </tr>
                `;
              })
              .join("");

      return `
        <div class="notice-banner">
          <span>${isAuth ? "<strong>Firebase Authentication &amp; Firestore:</strong> Active station accounts synced from <code>users/{uid}</code>. Admins cannot demote or deactivate their own session." : "<strong>Sample User Preview (Offline):</strong> Sign in with a Firebase Admin account to create or manage live users."}</span>
          <button class="btn btn-primary btn-sm" id="open-add-user-btn">+ Add Team Member</button>
        </div>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Station Operators &amp; Administrators</h2>
              <p class="card-subtitle">${filtered.length} member(s) displayed</p>
            </div>
            <div class="filter-group">
              <input id="user-search-input" class="input" type="search" placeholder="Search name or email..." value="${esc(userSearch)}" aria-label="Search users" />
              <select id="user-role-select" class="select" aria-label="Filter by role">
                <option value="all" ${userRoleFilter === "all" ? "selected" : ""}>All Roles</option>
                <option value="admin" ${userRoleFilter === "admin" ? "selected" : ""}>Admin</option>
                <option value="staff" ${userRoleFilter === "staff" ? "selected" : ""}>Staff</option>
              </select>
            </div>
          </div>

          <div class="table-responsive">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Assigned Unit</th>
                  <th>Last Active</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </section>
      `;
    },

    settings: function () {
      const { station } = SRS.state;
      const esc = SRS.escapeHtml;
      const isAuth = isAuthenticatedSession();
      const isAdmin = isAdminSession();

      if (isAuth && !isAdmin) {
        return `
          <section class="card" style="max-width:640px;">
            <div class="card-header">
              <div>
                <h2 class="card-title">Admin Access Required</h2>
                <p class="card-subtitle">Station settings, ThingSpeak keys, and item thresholds are managed by Administrators.</p>
              </div>
              <span class="badge badge-amber">Staff Role</span>
            </div>
            <p style="font-size:14px; color:var(--text-secondary); margin-bottom:16px;">
              Current provisional item thresholds: <strong>Warning ≥ ${station.thresholds.warningCount} items</strong> and <strong>Critical ≥ ${station.thresholds.criticalCount} items</strong> per uploaded counting batch.
            </p>
            <button class="btn btn-primary btn-sm" data-navigate="overview">Return to Overview</button>
          </section>
        `;
      }

      return `
        <form id="settings-form" style="display:flex; flex-direction:column; gap:20px;">
          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Station &amp; Hardware Configuration</h2>
                <p class="card-subtitle">General settings for the WeMos D1 R2 ESP8266 station node</p>
              </div>
              <span class="badge ${isAuth ? "badge-green" : "badge-amber"}">${isAuth ? "Firestore Synced" : "Offline Sample Preview"}</span>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label" for="cfg-station-name">Station Name</label>
                <input id="cfg-station-name" class="input" type="text" value="${esc(station.name)}" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="cfg-station-location">Campus Location</label>
                <input id="cfg-station-location" class="input" type="text" value="${esc(station.location)}" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="cfg-controller">Microcontroller</label>
                <input id="cfg-controller" class="input" type="text" value="${esc(station.controller)}" readonly />
                <span class="form-hint">Equipped with 3x FC-51 IR sensors and 1x M18 inductive sensor.</span>
              </div>
              <div class="form-field">
                <label class="form-label" for="cfg-interval">Telemetry Interval (seconds)</label>
                <select id="cfg-interval" class="select">
                  <option value="120" ${station.sampleIntervalSec === 120 ? "selected" : ""}>120 seconds (ESP8266 Upload Interval)</option>
                </select>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">ThingSpeak Cloud Platform (Channel Read API)</h2>
                <p class="card-subtitle">${isAuth ? "Shared in Firestore (settings/station) across Admin and Staff sessions" :
                  "Sample preview only — sign in as Admin to persist in Firestore"}</p>
              </div>
              <span id="settings-ts-status-badge" class="badge ${SRS.state.telemetry.connectionStatus === "error" ? "badge-red" :
                SRS.state.telemetry.mode === "live" ? "badge-green" : "badge-amber"}">${esc(station.thingspeak.status)}</span>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label" for="cfg-ts-channel">Channel ID</label>
                <input id="cfg-ts-channel" class="input" type="text" placeholder="e.g. 1234567" value="${esc(station.thingspeak.channelId)}" />
              </div>
              <div class="form-field">
                <label class="form-label" for="cfg-ts-read">Read API Key (optional for public channels)</label>
                <div class="input-group">
                  <input id="cfg-ts-read" class="input" type="password" autocomplete="off" placeholder="Enter Read API Key" value="${esc(station.thingspeak.readKey)}" />
                  <button type="button" class="btn btn-secondary btn-sm" id="toggle-read-key-btn">Show</button>
                </div>
              </div>
              <div class="form-field">
                <label class="form-label">Channel Field Mapping (Fields 1–4)</label>
                <div class="form-hint" style="padding-top:4px;">
                  Field 1: Bin 3 – General Waste · Field 2: Bin 2 – Other Recyclables · Field 3: Bin 1 – Metal · Field 4: M18 Inductive Detection Count
                </div>
              </div>
              <div class="form-field">
                <label class="form-label">Key Storage &amp; Security Note</label>
                <div class="form-hint" style="padding-top:4px;">
                  Never committed to GitHub. Read API keys remain restricted to authenticated active Admin and Staff users via Firestore rules.
                </div>
              </div>
            </div>
            <div style="display:flex; flex-wrap:wrap; justify-content:flex-end; gap:10px; margin-top:16px;">
              <button type="button" class="btn btn-secondary" id="use-sample-mode-btn">Use Sample Telemetry</button>
              <button type="button" class="btn btn-soft" id="connect-thingspeak-btn">Save &amp; Fetch ThingSpeak</button>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Bin Item Count Alert Thresholds</h2>
                <p class="card-subtitle">Provisional per-2-minute-cycle item count triggers for live Warning and Critical alerts</p>
              </div>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label" for="cfg-warn-count">Warning Threshold (items / uploaded batch)</label>
                <input id="cfg-warn-count" class="input" type="number" min="1" max="500" value="${station.thresholds.warningCount}" required />
              </div>
              <div class="form-field">
                <label class="form-label" for="cfg-crit-count">Critical Threshold (items / uploaded batch)</label>
                <input id="cfg-crit-count" class="input" type="number" min="2" max="1000" value="${station.thresholds.criticalCount}" required />
              </div>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:18px;">
              <button type="submit" class="btn btn-primary">${isAuth ? "Save Settings to Firestore" : "Apply Sample Preview Settings"}</button>
            </div>
          </section>
        </form>
      `;
    }
  };
})(window);
