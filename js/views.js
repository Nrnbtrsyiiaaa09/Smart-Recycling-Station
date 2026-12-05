(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});

  function getFillStatus(fillPercent, thresholds) {
    if (fillPercent >= thresholds.criticalFill) {
      return { label: "Full · Empty Now", badge: "badge-red", bar: "fill-red" };
    }
    if (fillPercent >= thresholds.warningFill) {
      return { label: "Near Full", badge: "badge-amber", bar: "fill-amber" };
    }
    return { label: "Normal", badge: "badge-green", bar: "fill-green" };
  }

  function renderBinBadge(binId) {
    if (binId === "metal") return { bg: "var(--teal-100)", color: "var(--teal-600)", abbr: "M" };
    if (binId === "other") return { bg: "var(--green-100)", color: "var(--green-700)", abbr: "R" };
    return { bg: "var(--slate-100)", color: "var(--slate-600)", abbr: "G" };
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
            <button class="btn btn-secondary btn-sm" data-navigate="settings">Settings</button>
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
      const isLive = telemetry.mode === "live";
      const curCycle = isLive ? cycles.currentCycle : null;

      const binBarsHtml = bins
        .map((bin) => {
          const hasFill = typeof bin.fillPercent === "number";
          const st = hasFill
            ? getFillStatus(bin.fillPercent, station.thresholds)
            : { label: "Count Only", badge: "badge-slate", bar: "fill-green" };
          const barWidth = hasFill ? bin.fillPercent : 0;
          const fillLabel = hasFill ? `${bin.fillPercent}% · ${bin.count} items` : `${bin.count} items`;
          return `
            <div style="display:flex; flex-direction:column; gap:6px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span style="font-weight:600; font-size:13px;">${esc(bin.name)}</span>
                <span style="font-size:12px; color:var(--text-secondary); font-weight:600;">${fillLabel}</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${st.bar}" style="width:${barWidth}%;"></div>
              </div>
            </div>
          `;
        })
        .join("");

      const activityHtml = recentActivity
        .slice(0, 5)
        .map((item) => {
          const iconStyle = renderBinBadge(item.binId);
          return `
            <div class="activity-item">
              <div class="activity-icon" style="background:${iconStyle.bg}; color:${iconStyle.color};">${iconStyle.abbr}</div>
              <div class="activity-content">
                <div class="activity-title">${esc(item.item)}</div>
                <div class="activity-meta">${esc(item.binName)} · ${esc(item.sensor)}</div>
              </div>
              <span class="activity-time">${esc(item.time)}</span>
            </div>
          `;
        })
        .join("");

      return `
        <section class="kpi-grid" aria-label="Key Recycling Metrics">
          <article class="kpi-card">
            <div class="kpi-top">
              <span class="kpi-label">Total Items Collected</span>
              <div class="kpi-icon kpi-icon-green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
              </div>
            </div>
            <div class="kpi-value">${m.totalItems.toLocaleString()}</div>
            <div class="kpi-meta">${curCycle ? `<span class="badge badge-green">Cycle #${curCycle.cycleNumber} · Current</span>` : isLive ? '<span class="badge badge-green">Bin 1 + Bin 2 + Bin 3</span>' : '<span class="trend-up">+12.4%</span><span>vs last 7 days</span>'}</div>
          </article>

          <article class="kpi-card">
            <div class="kpi-top">
              <span class="kpi-label">Bin 1 – Metal</span>
              <div class="kpi-icon kpi-icon-teal">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/></svg>
              </div>
            </div>
            <div class="kpi-value">${m.metalCount.toLocaleString()}</div>
            <div class="kpi-meta"><span class="badge badge-teal">${isLive ? "Field 1 · Live" : "M18 Inductive"}</span></div>
          </article>

          <article class="kpi-card">
            <div class="kpi-top">
              <span class="kpi-label">Bin 2 – Other Recyclables</span>
              <div class="kpi-icon kpi-icon-green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 19H4.815a1.83 1.83 0 0 1-1.57-.881L7.196 9.5"/><path d="M11 19h8.2a1.83 1.83 0 0 0 1.56-.89L19.53 15"/><path d="M9.34 5.81l1.1-1.89a1.83 1.83 0 0 1 3.1 0l3.94 6.84"/></svg>
              </div>
            </div>
            <div class="kpi-value">${m.otherCount.toLocaleString()}</div>
            <div class="kpi-meta"><span class="badge badge-green">${isLive ? "Field 2 · Live" : "FC-51 IR #2"}</span></div>
          </article>

          <article class="kpi-card">
            <div class="kpi-top">
              <span class="kpi-label">Bin 3 – General Waste</span>
              <div class="kpi-icon kpi-icon-slate">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></svg>
              </div>
            </div>
            <div class="kpi-value">${m.generalCount.toLocaleString()}</div>
            <div class="kpi-meta"><span class="badge badge-slate">${isLive ? "Field 3 · Live" : "FC-51 IR #3"}</span></div>
          </article>

          <article class="kpi-card">
            <div class="kpi-top">
              <span class="kpi-label">Recycling Rate</span>
              <div class="kpi-icon kpi-icon-green">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
              </div>
            </div>
            <div class="kpi-value">${m.recyclingRate}%</div>
            <div class="kpi-meta"><span class="trend-up">${m.recyclableItems.toLocaleString()}</span><span>recyclable items</span></div>
          </article>
        </section>

        <section class="overview-main-grid">
          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">2-Minute Cycle Analytics</h2>
                <p class="card-subtitle">${isLive ? `Final counts of completed 2-minute cycles${curCycle ? ` (active Cycle #${curCycle.cycleNumber} excluded until completed)` : ""}` : "Final accumulated counts across sample 2-minute cycles"}</p>
              </div>
              <div class="segmented-control" role="group" aria-label="Chart cycle range">
                <button class="segment-btn ${chartRange === "7c" ? "active" : ""}" data-chart-range="7c">7 Cycles</button>
                <button class="segment-btn ${chartRange === "30c" ? "active" : ""}" data-chart-range="30c">30 Cycles</button>
              </div>
            </div>
            <div id="overview-history-chart" class="chart-box"></div>
            <div class="chart-legend">
              <span class="legend-item"><span class="legend-swatch" style="background:#0d9488;"></span>Bin 1 – Metal</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#16a34a;"></span>Bin 2 – Other Recyclables</span>
              <span class="legend-item"><span class="legend-swatch" style="background:#94a3b8;"></span>Bin 3 – General Waste</span>
            </div>
          </article>

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Recent Activity</h2>
                <p class="card-subtitle">${isLive ? "Latest ThingSpeak channel feed entries" : "Latest simulated sensor detection events"}</p>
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
                <h2 class="card-title">${curCycle ? `Current 2-Minute Cycle (#${curCycle.cycleNumber})` : "Bin Capacity Snapshot"}</h2>
                <p class="card-subtitle">${curCycle ? `${curCycle.readingCount} / ${curCycle.expectedReadings} uploads (${curCycle.progressPercent}%) · ${esc(curCycle.timeWindow)}` : isLive ? "Counts retrieved from ThingSpeak Fields 1–3" : "Fill levels reported by FC-51 IR sensors"}</p>
              </div>
              <span class="badge badge-green">${curCycle ? `${curCycle.progressPercent}% Cycle` : "3 Active Bins"}</span>
            </div>
            ${
              curCycle
                ? `<div style="margin-bottom:14px;">
                    <div class="progress-track">
                      <div class="progress-fill fill-green" style="width:${curCycle.progressPercent}%;"></div>
                    </div>
                  </div>`
                : ""
            }
            <div style="display:flex; flex-direction:column; gap:14px;">${binBarsHtml}</div>
          </article>

          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">IoT Node &amp; Cloud Summary</h2>
                <p class="card-subtitle">${isLive ? "ThingSpeak Channel Read API · Auto-refresh every 20s" : "Sample Telemetry mode (configure ThingSpeak in Settings)"}</p>
              </div>
              <span class="badge ${telemetry.connectionStatus === "error" ? "badge-red" : telemetry.connectionStatus === "updating" ? "badge-amber" : isLive ? "badge-green" : "badge-amber"}">${telemetry.connectionStatus === "error" ? "Connection Error" : telemetry.connectionStatus === "updating" ? "Updating..." : isLive ? `Connected · Entry #${esc(telemetry.latestEntryId)}` : "Sample Mode"}</span>
            </div>
            <div class="bin-stats-grid">
              <div>
                <div class="stat-mini-label">Main Controller</div>
                <div class="stat-mini-value">${esc(station.controller)}</div>
              </div>
              <div>
                <div class="stat-mini-label">IoT Cloud Target</div>
                <div class="stat-mini-value">${station.thingspeak.channelId ? `ThingSpeak (#${esc(station.thingspeak.channelId)})` : "Not Configured"}</div>
              </div>
              <div>
                <div class="stat-mini-label">M18 Inductive Sensor (Field 4)</div>
                <div class="stat-mini-value"><span class="badge ${esc(m.inductiveSensorStatus.badgeClass)}">${esc(m.inductiveSensorStatus.label)}</span></div>
              </div>
              <div>
                <div class="stat-mini-label">${isLive ? "Last Successful Update" : "Wi-Fi Signal / Uptime"}</div>
                <div class="stat-mini-value">${isLive ? esc(telemetry.lastSuccessfulUpdateAt || telemetry.lastSyncedAt || "Just now") : `${esc(station.wifiRssi)} · ${esc(station.uptime)}`}</div>
              </div>
            </div>
          </article>
        </section>
      `;
    },

    "bin-monitoring": function () {
      const { bins, sensors, station, telemetry } = SRS.state;
      const esc = SRS.escapeHtml;
      const isLive = telemetry.mode === "live";

      const binCardsHtml = bins
        .map((bin) => {
          const hasFill = typeof bin.fillPercent === "number";
          const st = hasFill
            ? getFillStatus(bin.fillPercent, station.thresholds)
            : { label: "Live Count", badge: "badge-green", bar: "fill-green" };
          const barWidth = hasFill ? bin.fillPercent : 0;
          const weightText = typeof bin.estimatedKg === "number" ? `${bin.estimatedKg.toFixed(1)} kg` : "N/A";
          const sensorBadges = bin.sensors
            .map((s) => `<span class="badge badge-slate">${esc(s)}</span>`)
            .join("");
          return `
            <article class="card bin-card">
              <div class="bin-header">
                <div>
                  <h2 class="card-title">${esc(bin.name)}</h2>
                  <p class="card-subtitle">${esc(bin.description)}</p>
                </div>
                <span class="badge ${st.badge}">${st.label}</span>
              </div>

              <div>
                <div class="bin-fill-row">
                  <span class="bin-fill-percent">${hasFill ? `${bin.fillPercent}%` : `${bin.count}`}</span>
                  <span class="card-subtitle">${hasFill ? `Capacity ${bin.count} / ${bin.capacityItems} items` : "Reading from ThingSpeak"}</span>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${st.bar}" style="width:${barWidth}%;"></div>
                </div>
              </div>

              <div class="bin-stats-grid">
                <div>
                  <div class="stat-mini-label">Items Counted</div>
                  <div class="stat-mini-value">${bin.count.toLocaleString()}</div>
                </div>
                <div>
                  <div class="stat-mini-label">Est. Weight</div>
                  <div class="stat-mini-value">${weightText}</div>
                </div>
                <div>
                  <div class="stat-mini-label">${isLive ? "Latest Feed" : "Last Emptied"}</div>
                  <div class="stat-mini-value" style="font-size:12px;">${esc(bin.lastEmptied)}</div>
                </div>
                <div>
                  <div class="stat-mini-label">Collection Action</div>
                  <div>
                    <button class="btn btn-soft btn-sm" data-empty-bin="${esc(bin.id)}">Mark Emptied</button>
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
          const badgeCls = s.health === "Healthy" ? "badge-green" : "badge-amber";
          return `
            <tr>
              <td><strong>${esc(s.name)}</strong><div class="form-hint">${esc(s.model)}</div></td>
              <td><code>${esc(s.pin)}</code></td>
              <td>${esc(s.assignedBin)}</td>
              <td>${esc(s.role)}</td>
              <td>${esc(s.reading)}</td>
              <td><span class="badge ${badgeCls}">${esc(s.health)}</span></td>
            </tr>
          `;
        })
        .join("");

      return `
        <div class="notice-banner">
          <span><strong>Presentation Demo Controls:</strong> Simulate item detection on the UI without connecting the WeMos D1 R2 hardware yet.</span>
          <div class="filter-group">
            <button class="btn btn-secondary btn-sm" data-simulate-bin="metal">+ Metal Item</button>
            <button class="btn btn-secondary btn-sm" data-simulate-bin="other">+ Other Recyclable</button>
            <button class="btn btn-secondary btn-sm" data-simulate-bin="general">+ General Waste</button>
          </div>
        </div>

        <section class="grid-3">${binCardsHtml}</section>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Controller &amp; Sensor Diagnostics</h2>
              <p class="card-subtitle">WeMos D1 R2 ESP8266 GPIO mapping for 3x FC-51 IR sensors and 1x M18 inductive sensor</p>
            </div>
            <span class="badge badge-green">${isLive ? "Live: ThingSpeak Read API" : `Polling: Every ${station.sampleIntervalSec}s (Mock)`}</span>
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
      const { bins, hourlyActivity, telemetry, cycles } = SRS.state;
      const esc = SRS.escapeHtml;
      const isLive = telemetry.mode === "live";
      const completed = cycles.completedCycles || [];
      const curCycle = cycles.currentCycle;
      const allCyclesNewestFirst = [...(cycles.allCycles || [])].reverse();
      const bin1Share = m.totalItems > 0 ? ((m.metalCount / m.totalItems) * 100).toFixed(1) : "0";
      const hasWeights = bins.every((b) => typeof b.estimatedKg === "number");
      const totalKg = hasWeights ? `${bins.reduce((sum, b) => sum + b.estimatedKg, 0).toFixed(1)} kg` : "N/A";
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
          ? `<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:24px;">Connect ThingSpeak in Settings to view completed 2-minute cycle records.</td></tr>`
          : allCyclesNewestFirst
              .map((c) => {
                const statusBadge = c.isCompleted ? "badge-green" : "badge-teal";
                return `
                  <tr>
                    <td><strong>Cycle #${c.cycleNumber}</strong></td>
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
            <div class="kpi-label">${isLive ? "Completed 2m Cycles" : "Avg. Daily Throughput"}</div>
            <div class="kpi-value">${isLive ? completed.length : avgDaily}</div>
            <div class="kpi-meta"><span>${isLive && curCycle ? `Active: Cycle #${curCycle.cycleNumber} (${curCycle.progressPercent}%)` : "items / day"}</span></div>
          </article>
          <article class="kpi-card">
            <div class="kpi-label">${isLive ? "Avg. Items / Completed Cycle" : "Bin 1 – Metal Share"}</div>
            <div class="kpi-value">${isLive ? completedAvg : `${bin1Share}%`}</div>
            <div class="kpi-meta"><span>${isLive ? `Current cycle metal share: ${bin1Share}%` : "Sorted via M18 Inductive Sensor"}</span></div>
          </article>
          <article class="kpi-card">
            <div class="kpi-label">Estimated Total Mass</div>
            <div class="kpi-value">${totalKg}</div>
            <div class="kpi-meta"><span>${hasWeights ? "Across all 3 compartments" : "No weight sensor in ThingSpeak"}</span></div>
          </article>
          <article class="kpi-card">
            <div class="kpi-label">${isLive ? "Current Cycle Rate" : "Recycling Rate"}</div>
            <div class="kpi-value">${m.recyclingRate}%</div>
            <div class="kpi-meta"><span>(Bin 1 + Bin 2) / Total × 100</span></div>
          </article>
        </section>

        ${
          isLive
            ? `<section class="card">
                <div class="card-header">
                  <div>
                    <h2 class="card-title">Cycle-by-Cycle Comparison (2-Minute Cycles)</h2>
                    <p class="card-subtitle">Final cumulative totals of completed 2-minute cycles${curCycle ? ` (Cycle #${curCycle.cycleNumber} in progress)` : ""}</p>
                  </div>
                  <span class="badge badge-green">${completed.length} Completed${curCycle ? ` · Cycle #${curCycle.cycleNumber} Active` : ""}</span>
                </div>
                <div id="analytics-cycle-chart" class="chart-box"></div>
                <div class="chart-legend">
                  <span class="legend-item"><span class="legend-swatch" style="background:#0d9488;"></span>Bin 1 – Metal</span>
                  <span class="legend-item"><span class="legend-swatch" style="background:#16a34a;"></span>Bin 2 – Other Recyclables</span>
                  <span class="legend-item"><span class="legend-swatch" style="background:#94a3b8;"></span>Bin 3 – General Waste</span>
                </div>
              </section>`
            : ""
        }

        <section class="grid-2">
          <article class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Waste Composition Share</h2>
                <p class="card-subtitle">${isLive ? "Current 2-minute cycle distribution" : "Distribution across the 3 waste streams"}</p>
              </div>
              <button class="btn btn-secondary btn-sm" id="export-csv-btn">Export Sample CSV</button>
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
              <p class="card-subtitle">Automatic counter-reset cycle detection from ThingSpeak uploads</p>
            </div>
            <span class="badge ${isLive ? "badge-green" : "badge-amber"}">${isLive ? `${allCyclesNewestFirst.length} Cycle(s) Recorded` : "Live ThingSpeak Only"}</span>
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
      const { alerts, alertFilter } = SRS.state;
      const esc = SRS.escapeHtml;

      const filtered = alerts.filter((a) => {
        if (alertFilter === "all") return true;
        if (alertFilter === "resolved") return a.resolved;
        return !a.resolved && a.severity === alertFilter;
      });

      const listHtml =
        filtered.length === 0
          ? `<div class="card" style="text-align:center; color:var(--text-muted); padding:32px;">No alerts match the selected filter.</div>`
          : filtered
              .map((a) => {
                const badgeMap = {
                  critical: { cls: "badge-red", label: "Critical" },
                  warning: { cls: "badge-amber", label: "Warning" },
                  info: { cls: "badge-green", label: "Info" }
                };
                const b = badgeMap[a.severity] || badgeMap.info;
                return `
                  <article class="alert-item severity-${esc(a.severity)} ${a.resolved ? "resolved" : ""}">
                    <div style="display:flex; flex-direction:column; gap:6px;">
                      <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span class="badge ${b.cls}">${b.label}</span>
                        ${a.resolved ? '<span class="badge badge-slate">Resolved</span>' : ""}
                        ${!a.resolved && a.acknowledged ? '<span class="badge badge-teal">Acknowledged</span>' : ""}
                        <strong style="font-size:14px;">${esc(a.title)}</strong>
                      </div>
                      <p style="color:var(--text-secondary); font-size:13px;">${esc(a.message)}</p>
                      <div class="form-hint">${esc(a.source)} · ${esc(a.time)}</div>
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

      return `
        <div class="toolbar">
          <div class="segmented-control" role="group" aria-label="Alert severity filter">${filterBtns}</div>
          <button class="btn btn-secondary btn-sm" id="ack-all-alerts-btn">Acknowledge All Active</button>
        </div>
        <section class="alert-list">${listHtml}</section>
      `;
    },

    "user-management": function () {
      const { users, userSearch, userRoleFilter } = SRS.state;
      const esc = SRS.escapeHtml;

      const filtered = users.filter((u) => {
        const matchesRole = userRoleFilter === "all" || u.role === userRoleFilter;
        const q = userSearch.trim().toLowerCase();
        const matchesQuery =
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          u.role.toLowerCase().includes(q);
        return matchesRole && matchesQuery;
      });

      const rowsHtml =
        filtered.length === 0
          ? `<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:24px;">No team members found.</td></tr>`
          : filtered
              .map((u) => {
                const roleBadge =
                  u.role === "Admin"
                    ? "badge-green"
                    : u.role === "Supervisor"
                    ? "badge-teal"
                    : "badge-slate";
                const statusBadge = u.status === "Active" ? "badge-green" : "badge-slate";
                return `
                  <tr>
                    <td>
                      <strong>${esc(u.name)}</strong>
                      <div class="form-hint">${esc(u.email)}</div>
                    </td>
                    <td><span class="badge ${roleBadge}">${esc(u.role)}</span></td>
                    <td>${esc(u.assignedUnit)}</td>
                    <td>${esc(u.lastActive)}</td>
                    <td><span class="badge ${statusBadge}">${esc(u.status)}</span></td>
                    <td>
                      <button class="btn btn-secondary btn-sm" data-toggle-user="${esc(u.id)}">
                        ${u.status === "Active" ? "Set Inactive" : "Activate"}
                      </button>
                    </td>
                  </tr>
                `;
              })
              .join("");

      return `
        <div class="notice-banner">
          <span><strong>UI Preview Only:</strong> Authentication and database persistence are not enabled yet. This view previews operator &amp; supervisor roles.</span>
          <button class="btn btn-primary btn-sm" id="open-add-user-btn">+ Add Team Member</button>
        </div>

        <section class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Station Operators &amp; Project Team</h2>
              <p class="card-subtitle">${filtered.length} member(s) displayed</p>
            </div>
            <div class="filter-group">
              <input id="user-search-input" class="input" type="search" placeholder="Search name or email..." value="${esc(userSearch)}" aria-label="Search users" />
              <select id="user-role-select" class="select" aria-label="Filter by role">
                <option value="all" ${userRoleFilter === "all" ? "selected" : ""}>All Roles</option>
                <option value="Admin" ${userRoleFilter === "Admin" ? "selected" : ""}>Admin</option>
                <option value="Supervisor" ${userRoleFilter === "Supervisor" ? "selected" : ""}>Supervisor</option>
                <option value="Operator" ${userRoleFilter === "Operator" ? "selected" : ""}>Operator</option>
                <option value="Maintenance" ${userRoleFilter === "Maintenance" ? "selected" : ""}>Maintenance</option>
                <option value="Viewer" ${userRoleFilter === "Viewer" ? "selected" : ""}>Viewer</option>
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

      return `
        <form id="settings-form" style="display:flex; flex-direction:column; gap:20px;">
          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">Station &amp; Hardware Configuration</h2>
                <p class="card-subtitle">General settings for the WeMos D1 R2 ESP8266 station node</p>
              </div>
              <span class="badge badge-green">Frontend Config Preview</span>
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
                  <option value="15" ${station.sampleIntervalSec === 15 ? "selected" : ""}>15 seconds (ThingSpeak Free Tier)</option>
                  <option value="30" ${station.sampleIntervalSec === 30 ? "selected" : ""}>30 seconds</option>
                  <option value="60" ${station.sampleIntervalSec === 60 ? "selected" : ""}>60 seconds</option>
                </select>
              </div>
            </div>
          </section>

          <section class="card">
            <div class="card-header">
              <div>
                <h2 class="card-title">ThingSpeak Cloud Platform (Channel Read API)</h2>
                <p class="card-subtitle">Configure your Channel ID and Read API Key in this browser without hardcoding secrets</p>
              </div>
              <span id="settings-ts-status-badge" class="badge ${SRS.state.telemetry.connectionStatus === "error" ? "badge-red" : SRS.state.telemetry.mode === "live" ? "badge-green" : "badge-amber"}">${esc(station.thingspeak.status)}</span>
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
                  Field 1: Bin 1 – Metal · Field 2: Bin 2 – Other Recyclables · Field 3: Bin 3 – General Waste · Field 4: M18 Inductive Sensor
                </div>
              </div>
              <div class="form-field">
                <label class="form-label">Key Storage &amp; Security Note</label>
                <div class="form-hint" style="padding-top:4px;">
                  Saved only in browser <code>localStorage</code> (never hardcoded in source files). For production private channels, route requests through a backend proxy with environment variables.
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
                <h2 class="card-title">Bin Fill Alert Thresholds</h2>
                <p class="card-subtitle">Controls when Warning and Critical badges trigger across the dashboard</p>
              </div>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label class="form-label" for="cfg-warn-fill">Warning Threshold (%)</label>
                <input id="cfg-warn-fill" class="input" type="number" min="40" max="90" value="${station.thresholds.warningFill}" />
              </div>
              <div class="form-field">
                <label class="form-label" for="cfg-crit-fill">Critical Threshold (%)</label>
                <input id="cfg-crit-fill" class="input" type="number" min="60" max="100" value="${station.thresholds.criticalFill}" />
              </div>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:18px;">
              <button type="submit" class="btn btn-primary">Save Settings Preview</button>
            </div>
          </section>
        </form>
      `;
    }
  };
})(window);
