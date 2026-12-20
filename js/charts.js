(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function drawHistoricalSvg(container, dataset) {
    if (!dataset || dataset.length === 0) {
      container.innerHTML = `
        <div style="padding:36px 16px; text-align:center; color:var(--text-muted); font-size:13px;">
          No completed 2-minute cycles yet. A cycle will appear here once its 2-minute counting period finishes.
        </div>
      `;
      container._srsRenderedSize = null;
      return;
    }

    const isDense = dataset.length > 10;
    const measuredW = container.clientWidth || 680;
    const measuredH = container.clientHeight || (isDense ? 300 : 290);
    const width = Math.max(240, Math.round(measuredW));
    const height = Math.max(isDense ? 270 : 250, Math.round(measuredH));
    container._srsRenderedSize = { width, height };

    const pad = { top: 18, right: 16, bottom: isDense ? 54 : 32, left: 44 };
    const plotW = width - pad.left - pad.right;
    const plotH = Math.max(120, height - pad.top - pad.bottom);

    const rawMax = Math.max(
      0,
      ...dataset.flatMap((d) => [d.metal, d.other, d.general])
    );
    let yMax;
    if (rawMax <= 8) yMax = 8;
    else if (rawMax <= 12) yMax = 12;
    else if (rawMax <= 20) yMax = 20;
    else yMax = Math.ceil(rawMax / 20) * 20;
    const gridSteps = 4;

    let gridLines = "";
    for (let i = 0; i <= gridSteps; i++) {
      const val = Math.round((yMax / gridSteps) * i);
      const y = pad.top + plotH - (val / yMax) * plotH;
      gridLines += `
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#D8EBDF" stroke-dasharray="${i === 0 ? "0" : "4 4"}" />
        <text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#637D71">${val}</text>
      `;
    }

    const groupW = plotW / dataset.length;
    const gap = isDense ? 1.5 : 4;
    const maxBarW = (groupW * 0.78 - gap * 2) / 3;
    const barW = Math.min(20, Math.max(3, maxBarW));
    const groupInnerW = barW * 3 + gap * 2;

    let barsHtml = "";
    dataset.forEach((d, idx) => {
      const slotLeft = pad.left + idx * groupW;
      const groupX = slotLeft + (groupW - groupInnerW) / 2;
      const hasData = d.hasData !== false;

      if (!hasData) {
        barsHtml += `
          <rect
            x="${slotLeft.toFixed(1)}"
            y="${pad.top}"
            width="${groupW.toFixed(1)}"
            height="${plotH}"
            fill="transparent"
            data-tooltip="${escapeHtml(d.label)} · No readings recorded"
          />
        `;
      } else {
        const series = [
          { key: "Bin 1 – Metal", val: d.metal, color: "#2786C7" },
          { key: "Bin 2 – Other Recyclables", val: d.other, color: "#168747" },
          { key: "Bin 3 – General Waste", val: d.general, color: "#87939D" }
        ];

        series.forEach((s, sIdx) => {
          const barH = s.val > 0 ? Math.max(2, (s.val / yMax) * plotH) : 0;
          const x = groupX + sIdx * (barW + gap);
          const y = pad.top + plotH - barH;
          const tip = `${escapeHtml(d.label)} · ${s.key}: ${s.val} items`;
          if (barH > 0) {
            barsHtml += `
              <rect
                class="svg-bar"
                x="${x.toFixed(1)}"
                y="${y.toFixed(1)}"
                width="${barW.toFixed(1)}"
                height="${barH.toFixed(1)}"
                rx="${isDense ? "2" : "4"}"
                fill="${s.color}"
                data-tooltip="${tip}"
              />
            `;
          }
        });
      }

      const labelX = slotLeft + groupW / 2;
      if (isDense) {
        const labelY = pad.top + plotH + 14;
        barsHtml += `
          <text
            x="${labelX.toFixed(1)}"
            y="${labelY}"
            text-anchor="end"
            font-size="9.5"
            font-weight="600"
            fill="${hasData ? "#18352A" : "#87939D"}"
            transform="rotate(-45 ${labelX.toFixed(1)} ${labelY})"
          >${escapeHtml(d.label)}</text>
        `;
      } else {
        barsHtml += `
          <text x="${labelX.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="${hasData ? "#18352A" : "#87939D"}">${escapeHtml(d.label)}</text>
        `;
      }
    });

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Historical recycling counts chart">
        ${gridLines}
        ${barsHtml}
      </svg>
    `;

    SRS.bindChartTooltips(container);
  }

  /**
   * Renders a responsive multi-series grouped bar chart in SVG for historical recycling counts.
   */
  SRS.renderHistoricalChart = function (containerId, dataset) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container._srsDataset = dataset;
    drawHistoricalSvg(container, dataset);

    if (!container._srsResizeObserver && typeof ResizeObserver !== "undefined") {
      container._srsResizeObserver = new ResizeObserver(() => {
        if (!container.isConnected) return;
        const prev = container._srsRenderedSize;
        const nextW = Math.max(240, Math.round(container.clientWidth || 0));
        const isDense = (container._srsDataset || []).length > 10;
        const nextH = Math.max(isDense ? 270 : 250, Math.round(container.clientHeight || 0));
        if (!prev || Math.abs(prev.width - nextW) > 2 || Math.abs(prev.height - nextH) > 2) {
          drawHistoricalSvg(container, container._srsDataset);
        }
      });
      container._srsResizeObserver.observe(container);
    }
  };

  /**
   * Renders a donut breakdown chart for waste composition.
   */
  SRS.renderDonutChart = function (containerId, bins) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const rawTotal = bins.reduce((sum, b) => sum + b.count, 0);
    const total = rawTotal || 1;
    const size = 210;
    const cx = size / 2;
    const cy = size / 2;
    const radius = 74;
    const strokeWidth = 26;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;
    const segments = bins
      .map((b) => {
        const fraction = b.count / total;
        const dash = fraction * circumference;
        const pct = (fraction * 100).toFixed(1);
        const seg = `
          <circle
            class="svg-bar"
            cx="${cx}"
            cy="${cy}"
            r="${radius}"
            fill="transparent"
            stroke="${b.color}"
            stroke-width="${strokeWidth}"
            stroke-dasharray="${dash.toFixed(2)} ${circumference.toFixed(2)}"
            stroke-dashoffset="${(-offset).toFixed(2)}"
            transform="rotate(-90 ${cx} ${cy})"
            data-tooltip="${escapeHtml(b.name)}: ${b.count} items (${pct}%)"
          />
        `;
        offset += dash;
        return seg;
      })
      .join("");

    const recyclable = bins
      .filter((b) => b.id !== "general")
      .reduce((s, b) => s + b.count, 0);
    const rate = rawTotal > 0 ? ((recyclable / rawTotal) * 100).toFixed(1) : "0";

    container.innerHTML = `
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Waste composition donut chart">
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="#EAF8EF" stroke-width="${strokeWidth}" />
        ${segments}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="22" font-weight="800" fill="#18352A">${rate}%</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="11" font-weight="600" fill="#637D71">Recycled</text>
      </svg>
    `;

    SRS.bindChartTooltips(container);
  };

  /**
   * Renders a clean vertical bar chart for hourly collection activity.
   */
  SRS.renderHourlyChart = function (containerId, hourlyData) {
    const container = document.getElementById(containerId);
    if (!container || !hourlyData || hourlyData.length === 0) return;

    const width = 540;
    const height = 230;
    const pad = { top: 20, right: 16, bottom: 34, left: 40 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const maxVal = Math.max(20, ...hourlyData.map((d) => d.count));
    const yMax = Math.ceil(maxVal / 25) * 25;

    let grid = "";
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((yMax / 4) * i);
      const y = pad.top + plotH - (val / yMax) * plotH;
      grid += `
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#D8EBDF" stroke-dasharray="${i === 0 ? "0" : "4 4"}" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#637D71">${val}</text>
      `;
    }

    const slotW = plotW / hourlyData.length;
    const barW = Math.min(34, slotW * 0.52);

    const bars = hourlyData
      .map((d, idx) => {
        const barH = Math.max(4, (d.count / yMax) * plotH);
        const x = pad.left + idx * slotW + (slotW - barW) / 2;
        const y = pad.top + plotH - barH;
        return `
          <rect
            class="svg-bar"
            x="${x.toFixed(1)}"
            y="${y.toFixed(1)}"
            width="${barW.toFixed(1)}"
            height="${barH.toFixed(1)}"
            rx="6"
            fill="#168747"
            data-tooltip="${escapeHtml(d.hour)}: ${d.count} items collected"
          />
          <text x="${(x + barW / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="11" font-weight="600" fill="#18352A">${escapeHtml(d.hour)}</text>
        `;
      })
      .join("");

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Hourly disposal throughput chart">
        ${grid}
        ${bars}
      </svg>
    `;

    SRS.bindChartTooltips(container);
  };

  function formatAxisFeedTimestamp(isoString, multiDay) {
    if (!isoString) return "";
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return String(isoString).slice(0, 12);
    if (multiDay) {
      return d.toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    }
    return d.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  function formatTooltipFeedTimestamp(isoString) {
    if (!isoString) return "Unknown time";
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return String(isoString);
    return d.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  function parseFiniteReading(val) {
    if (val === null || val === undefined || typeof val === "boolean") return null;
    if (typeof val === "string" && val.trim() === "") return null;
    const n = Number(val);
    return Number.isFinite(n) ? Math.max(0, n) : null;
  }

  function parseField4Binary(f) {
    const raw =
      f && f.field4Status && f.field4Status.raw !== undefined && f.field4Status.raw !== null
        ? String(f.field4Status.raw).trim()
        : f && f.field4 !== undefined && f.field4 !== null
          ? String(f.field4).trim()
          : "";
    if (raw === "1") return 1;
    if (raw === "0") return 0;
    return null;
  }

  function drawRawFeedLineSvg(container, feeds) {
    if (!feeds || feeds.length === 0) {
      container.innerHTML = `
        <div style="padding:36px 16px; text-align:center; color:var(--text-muted); font-size:13px;">
          No raw ThingSpeak feed entries loaded yet. Connect Live ThingSpeak in Settings to view historical Fields 1–4 readings over time.
        </div>
      `;
      container._srsRenderedSize = null;
      return;
    }

    const orderedFeeds = feeds
      .map((f, origIdx) => ({ f, origIdx, ts: Date.parse(f && f.created_at) }))
      .sort((a, b) => {
        const aValid = Number.isFinite(a.ts);
        const bValid = Number.isFinite(b.ts);
        if (aValid && bValid && a.ts !== b.ts) return a.ts - b.ts;
        const aId = Number(a.f && a.f.entry_id);
        const bId = Number(b.f && b.f.entry_id);
        if (Number.isFinite(aId) && Number.isFinite(bId) && aId !== bId) return aId - bId;
        return a.origIdx - b.origIdx;
      });

    const measuredW = container.clientWidth || 720;
    const width = Math.max(260, Math.round(measuredW));
    const height = width < 480 ? 310 : 330;
    container._srsRenderedSize = { width, height };

    const pad = { top: 20, right: 20, bottom: 38, left: 46 };
    const statusBandH = 44;
    const bandGap = 24;
    const plotW = Math.max(120, width - pad.left - pad.right);
    const mainH = Math.max(120, height - pad.top - pad.bottom - statusBandH - bandGap);
    const mainBottom = pad.top + mainH;
    const statusTop = mainBottom + bandGap;
    const statusBottom = statusTop + statusBandH;

    const numericValues = orderedFeeds.flatMap(({ f }) =>
      [parseFiniteReading(f.field1), parseFiniteReading(f.field2), parseFiniteReading(f.field3)].filter(
        (v) => v !== null
      )
    );
    const rawMax = Math.max(4, ...numericValues);
    let yMax;
    if (rawMax <= 6) yMax = 6;
    else if (rawMax <= 10) yMax = 10;
    else if (rawMax <= 20) yMax = 20;
    else yMax = Math.ceil(rawMax / 10) * 10;

    let gridHtml = "";
    for (let i = 0; i <= 4; i++) {
      const val = Math.round((yMax / 4) * i);
      const y = pad.top + mainH - (val / yMax) * mainH;
      gridHtml += `
        <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${width - pad.right}" y2="${y.toFixed(1)}" stroke="#D8EBDF" stroke-dasharray="${i === 0 ? "0" : "4 4"}" />
        <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#637D71">${val}</text>
      `;
    }

    // Separate binary track for Field 4 (0 / 1); transparent background matching Fields 1-3 grid
    const f4OneY = statusTop + 11;
    const f4ZeroY = statusBottom - 11;
    gridHtml += `
      <line x1="${pad.left}" y1="${f4OneY}" x2="${width - pad.right}" y2="${f4OneY}" stroke="#D8EBDF" stroke-dasharray="3 3" />
      <line x1="${pad.left}" y1="${f4ZeroY}" x2="${width - pad.right}" y2="${f4ZeroY}" stroke="#D8EBDF" />
      <text x="${pad.left - 8}" y="${f4OneY + 4}" text-anchor="end" font-size="10" font-weight="600" fill="#E66B42">1</text>
      <text x="${pad.left - 8}" y="${f4ZeroY + 3}" text-anchor="end" font-size="10" font-weight="600" fill="#637D71">0</text>
    `;

    const count = orderedFeeds.length;
    const allTimesValid = orderedFeeds.every((item) => Number.isFinite(item.ts));
    const minTs = allTimesValid ? orderedFeeds[0].ts : NaN;
    const maxTs = allTimesValid ? orderedFeeds[count - 1].ts : NaN;
    const useTimeScale = allTimesValid && maxTs > minTs;
    const multiDay = allTimesValid
      ? new Date(minTs).toDateString() !== new Date(maxTs).toDateString()
      : false;

    const xCoords = orderedFeeds.map((item, idx) => {
      if (count <= 1) return pad.left + plotW / 2;
      if (useTimeScale) {
        return pad.left + ((item.ts - minTs) / (maxTs - minTs)) * plotW;
      }
      return pad.left + (idx / (count - 1)) * plotW;
    });

    // Break lines across unusually large idle/outage gaps (e.g. >3 min for ~20s ThingSpeak cadence)
    let gapBreakMs = 3 * 60 * 1000;
    if (allTimesValid && count > 2) {
      const positiveDeltas = [];
      for (let i = 1; i < count; i++) {
        const dt = orderedFeeds[i].ts - orderedFeeds[i - 1].ts;
        if (dt > 0) positiveDeltas.push(dt);
      }
      if (positiveDeltas.length > 0) {
        positiveDeltas.sort((a, b) => a - b);
        const medianDt = positiveDeltas[Math.floor(positiveDeltas.length / 2)];
        gapBreakMs = Math.max(3 * 60 * 1000, medianDt * 4);
      }
    }

    const hasLongGapBefore = orderedFeeds.map((item, idx) => {
      if (idx === 0 || !allTimesValid) return false;
      return item.ts - orderedFeeds[idx - 1].ts > gapBreakMs;
    });

    let gapsHtml = "";
    hasLongGapBefore.forEach((isGap, idx) => {
      if (!isGap) return;
      const gx = xCoords[idx - 1];
      const gw = Math.max(0, xCoords[idx] - gx);
      if (gw > 2) {
        gapsHtml += `
          <rect x="${gx.toFixed(1)}" y="${pad.top}" width="${gw.toFixed(1)}" height="${mainH}" fill="rgba(135, 147, 157, 0.07)" />
          <rect x="${gx.toFixed(1)}" y="${f4OneY.toFixed(1)}" width="${gw.toFixed(1)}" height="${(f4ZeroY - f4OneY).toFixed(1)}" fill="rgba(135, 147, 157, 0.07)" />
          <line x1="${gx.toFixed(1)}" y1="${pad.top}" x2="${gx.toFixed(1)}" y2="${f4ZeroY.toFixed(1)}" stroke="#CBD5D0" stroke-dasharray="3 3" />
          <line x1="${xCoords[idx].toFixed(1)}" y1="${pad.top}" x2="${xCoords[idx].toFixed(1)}" y2="${f4ZeroY.toFixed(1)}" stroke="#CBD5D0" stroke-dasharray="3 3" />
        `;
      }
    });

    const seriesMeta = [
      { key: "field1", label: "Field 1 · Bin 1 – Metal", color: "#2786C7" },
      { key: "field2", label: "Field 2 · Bin 2 – Other Recyclables", color: "#168747" },
      { key: "field3", label: "Field 3 · Bin 3 – General Waste", color: "#87939D" }
    ];

    let linesHtml = "";
    seriesMeta.forEach((s) => {
      let segment = [];
      orderedFeeds.forEach(({ f }, idx) => {
        if (hasLongGapBefore[idx] && segment.length > 0) {
          if (segment.length >= 2) {
            linesHtml += `
        <polyline fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${segment.join(" ")}" />
      `;
          }
          segment = [];
        }
        const val = parseFiniteReading(f[s.key]);
        if (val === null) {
          if (segment.length >= 2) {
            linesHtml += `
        <polyline fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${segment.join(" ")}" />
      `;
          }
          segment = [];
          return;
        }
        const x = xCoords[idx];
        const y = pad.top + mainH - (val / yMax) * mainH;
        segment.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      });
      if (segment.length >= 2) {
        linesHtml += `
        <polyline fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${segment.join(" ")}" />
      `;
      }
    });

    // Step polyline for Field 4 (binary 0 or 1; breaks on missing/Unavailable values or long gaps)
    let f4Segment = [];
    let prevF4Val = null;
    orderedFeeds.forEach(({ f }, idx) => {
      if (hasLongGapBefore[idx]) {
        if (f4Segment.length >= 2) {
          linesHtml += `
      <polyline fill="none" stroke="#E66B42" stroke-width="2" stroke-linejoin="round" points="${f4Segment.join(" ")}" />
    `;
        }
        f4Segment = [];
        prevF4Val = null;
      }
      const f4Val = parseField4Binary(f);
      if (f4Val === null) {
        if (f4Segment.length >= 2) {
          linesHtml += `
      <polyline fill="none" stroke="#E66B42" stroke-width="2" stroke-linejoin="round" points="${f4Segment.join(" ")}" />
    `;
        }
        f4Segment = [];
        prevF4Val = null;
        return;
      }
      const x = xCoords[idx];
      const y = f4Val === 1 ? f4OneY : f4ZeroY;
      if (prevF4Val !== null) {
        const prevY = prevF4Val === 1 ? f4OneY : f4ZeroY;
        f4Segment.push(`${x.toFixed(1)},${prevY.toFixed(1)}`);
      }
      f4Segment.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      prevF4Val = f4Val;
    });
    if (f4Segment.length >= 2) {
      linesHtml += `
      <polyline fill="none" stroke="#E66B42" stroke-width="2" stroke-linejoin="round" points="${f4Segment.join(" ")}" />
    `;
    }

    // Interactive points & bounded hit targets
    let pointsHtml = "";
    const maxHitHalfW = 24;
    orderedFeeds.forEach(({ f }, idx) => {
      const x = xCoords[idx];
      const v1 = parseFiniteReading(f.field1);
      const v2 = parseFiniteReading(f.field2);
      const v3 = parseFiniteReading(f.field3);
      const f4Val = parseField4Binary(f);
      const f4Label =
        f4Val === 1 ? "1 (Metal Detected)" : f4Val === 0 ? "0 (Standby)" : "Unavailable";
      const tip = `Entry #${f.entry_id ?? idx + 1} (${formatTooltipFeedTimestamp(f.created_at)}) · F1 Metal: ${v1 !== null ? v1 : "N/A"} | F2 Other: ${v2 !== null ? v2 : "N/A"} | F3 General: ${v3 !== null ? v3 : "N/A"} | F4 M18: ${f4Label}`;

      const dotR = count > 60 ? 2.2 : 3.2;
      if (v1 !== null) {
        const y1 = pad.top + mainH - (v1 / yMax) * mainH;
        pointsHtml += `\n        <circle cx="${x.toFixed(1)}" cy="${y1.toFixed(1)}" r="${dotR}" fill="#2786C7" stroke="#ffffff" stroke-width="1" />`;
      }
      if (v2 !== null) {
        const y2 = pad.top + mainH - (v2 / yMax) * mainH;
        pointsHtml += `\n        <circle cx="${x.toFixed(1)}" cy="${y2.toFixed(1)}" r="${dotR}" fill="#168747" stroke="#ffffff" stroke-width="1" />`;
      }
      if (v3 !== null) {
        const y3 = pad.top + mainH - (v3 / yMax) * mainH;
        pointsHtml += `\n        <circle cx="${x.toFixed(1)}" cy="${y3.toFixed(1)}" r="${dotR}" fill="#87939D" stroke="#ffffff" stroke-width="1" />`;
      }
      if (f4Val !== null) {
        const f4Y = f4Val === 1 ? f4OneY : f4ZeroY;
        pointsHtml += `\n        <circle cx="${x.toFixed(1)}" cy="${f4Y.toFixed(1)}" r="${dotR}" fill="#E66B42" stroke="#ffffff" stroke-width="1" />`;
      }

      const rawLeft = idx === 0 ? pad.left : (xCoords[idx - 1] + x) / 2;
      const rawRight = idx === count - 1 ? width - pad.right : (x + xCoords[idx + 1]) / 2;
      const hitLeft = Math.max(rawLeft, x - maxHitHalfW);
      const hitRight = Math.min(rawRight, x + maxHitHalfW);
      const hitW = Math.max(6, hitRight - hitLeft);
      pointsHtml += `
        <rect x="${hitLeft.toFixed(1)}" y="${pad.top}" width="${hitW.toFixed(1)}" height="${statusBottom - pad.top}" fill="transparent" data-tooltip="${escapeHtml(tip)}" />
      `;
    });

    // 5-7 well-spaced X-axis timestamp labels on desktop, 2-3 on mobile, collision-free
    const estimateLabelBox = (idx, anchor, labelText) => {
      const x = xCoords[idx];
      const estW = Math.max(48, labelText.length * 6.4);
      if (anchor === "start") return { left: x, right: x + estW };
      if (anchor === "end") return { left: x - estW, right: x };
      return { left: x - estW / 2, right: x + estW / 2 };
    };

    const labelPaddingPx = 16;
    const chosenIndices = [];
    const chosenBoxes = [];
    const targetLabelCount = width < 380 ? 2 : width < 520 ? 3 : width < 700 ? 5 : 6;

    const firstText = formatAxisFeedTimestamp(orderedFeeds[0].f.created_at, multiDay);
    let firstBox = { left: pad.left, right: pad.left };
    if (firstText) {
      const firstAnchor = count === 1 ? "middle" : "start";
      firstBox = estimateLabelBox(0, firstAnchor, firstText);
      chosenIndices.push({ idx: 0, anchor: firstAnchor, text: firstText });
      chosenBoxes.push(firstBox);
    }

    let lastEntry = null;
    if (count > 1) {
      const lastIdx = count - 1;
      const lastText = formatAxisFeedTimestamp(orderedFeeds[lastIdx].f.created_at, multiDay);
      if (lastText) {
        const lastBox = estimateLabelBox(lastIdx, "end", lastText);
        if (lastBox.left >= firstBox.right + labelPaddingPx) {
          lastEntry = { idx: lastIdx, anchor: "end", text: lastText, box: lastBox };
        }
      }
    }

    if (count > 2 && targetLabelCount > 2 && lastEntry) {
      const intermediateSlots = targetLabelCount - 2;
      let prevRight = firstBox.right;
      for (let slot = 1; slot <= intermediateSlots; slot++) {
        const targetX = pad.left + (slot / (intermediateSlots + 1)) * plotW;
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let i = 1; i < count - 1; i++) {
          if (chosenIndices.some((c) => c.idx === i)) continue;
          const dist = Math.abs(xCoords[i] - targetX);
          if (dist < bestDist) {
            const candidateText = formatAxisFeedTimestamp(orderedFeeds[i].f.created_at, multiDay);
            if (!candidateText) continue;
            const box = estimateLabelBox(i, "middle", candidateText);
            if (box.left >= prevRight + labelPaddingPx && box.right <= lastEntry.box.left - labelPaddingPx) {
              bestDist = dist;
              bestIdx = i;
            }
          }
        }
        if (bestIdx !== -1) {
          const text = formatAxisFeedTimestamp(orderedFeeds[bestIdx].f.created_at, multiDay);
          const box = estimateLabelBox(bestIdx, "middle", text);
          chosenIndices.push({ idx: bestIdx, anchor: "middle", text });
          chosenBoxes.push(box);
          prevRight = box.right;
        }
      }
    }

    if (lastEntry) {
      chosenIndices.push({ idx: lastEntry.idx, anchor: lastEntry.anchor, text: lastEntry.text });
    }

    const xAxisHtml = chosenIndices
      .map(
        ({ idx, anchor, text }) => `
          <text x="${xCoords[idx].toFixed(1)}" y="${height - 10}" text-anchor="${anchor}" font-size="10.5" font-weight="600" fill="#637D71">${escapeHtml(text)}</text>
        `
      )
      .join("");

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Raw ThingSpeak sensor readings line chart (Fields 1–3 counts and Field 4 M18 Inductive 0/1 status)">
        ${gridHtml}
        ${gapsHtml}
        ${linesHtml}
        ${pointsHtml}
        ${xAxisHtml}
      </svg>
    `;

    SRS.bindChartTooltips(container);
  }

  /**
   * Renders a multi-series SVG line chart of raw ThingSpeak Fields 1-3 plus separate Field 4 (0/1) status.
   */
  SRS.renderRawFeedLineChart = function (containerId, feeds) {
    const container = document.getElementById(containerId);
    if (!container) return;

    container._srsRawFeeds = feeds;
    drawRawFeedLineSvg(container, feeds);

    if (!container._srsRawResizeObserver && typeof ResizeObserver !== "undefined") {
      container._srsRawResizeObserver = new ResizeObserver(() => {
        if (!container.isConnected) return;
        const prev = container._srsRenderedSize;
        const nextW = Math.max(260, Math.round(container.clientWidth || 0));
        if (!prev || Math.abs(prev.width - nextW) > 4) {
          if (typeof requestAnimationFrame === "function") {
            if (container._srsResizeRaf) cancelAnimationFrame(container._srsResizeRaf);
            container._srsResizeRaf = requestAnimationFrame(() => {
              container._srsResizeRaf = null;
              if (container.isConnected) {
                drawRawFeedLineSvg(container, container._srsRawFeeds);
              }
            });
          } else {
            drawRawFeedLineSvg(container, container._srsRawFeeds);
          }
        }
      });
      container._srsRawResizeObserver.observe(container);
    }
  };

  SRS.bindChartTooltips = function (root) {
    const tooltip = document.getElementById("chart-tooltip");
    if (!tooltip) return;

    root.querySelectorAll("[data-tooltip]").forEach((el) => {
      el.style.cursor = "pointer";
      el.addEventListener("mouseenter", (e) => {
        tooltip.textContent = el.getAttribute("data-tooltip");
        tooltip.classList.add("visible");
        positionTooltip(e, tooltip);
      });
      el.addEventListener("mousemove", (e) => {
        positionTooltip(e, tooltip);
      });
      el.addEventListener("mouseleave", () => {
        tooltip.classList.remove("visible");
      });
    });
  };

  function positionTooltip(event, tooltip) {
    const offset = 12;
    const x = Math.min(window.innerWidth - tooltip.offsetWidth - 12, event.clientX + offset);
    const y = Math.max(12, event.clientY - tooltip.offsetHeight - offset);
    tooltip.style.left = `${x}px`;
    tooltip.style.top = `${y}px`;
  }

  SRS.escapeHtml = escapeHtml;
})(window);
