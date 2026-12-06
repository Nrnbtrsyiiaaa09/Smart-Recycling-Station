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
    const width = Math.max(320, Math.round(measuredW));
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
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#e2e8e5" stroke-dasharray="${i === 0 ? "0" : "4 4"}" />
        <text x="${pad.left - 10}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${val}</text>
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
          { key: "Bin 1 – Metal", val: d.metal, color: "#0d9488" },
          { key: "Bin 2 – Other Recyclables", val: d.other, color: "#16a34a" },
          { key: "Bin 3 – General Waste", val: d.general, color: "#94a3b8" }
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
            fill="${hasData ? "#475569" : "#94a3b8"}"
            transform="rotate(-45 ${labelX.toFixed(1)} ${labelY})"
          >${escapeHtml(d.label)}</text>
        `;
      } else {
        barsHtml += `
          <text x="${labelX.toFixed(1)}" y="${height - 8}" text-anchor="middle" font-size="11" font-weight="600" fill="${hasData ? "#475569" : "#94a3b8"}">${escapeHtml(d.label)}</text>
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
        const nextW = Math.max(320, Math.round(container.clientWidth || 0));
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
        <circle cx="${cx}" cy="${cy}" r="${radius}" fill="transparent" stroke="#f1f5f9" stroke-width="${strokeWidth}" />
        ${segments}
        <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="22" font-weight="800" fill="#0f172a">${rate}%</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" font-size="11" font-weight="600" fill="#64748b">Recycled</text>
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
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#e2e8e5" stroke-dasharray="${i === 0 ? "0" : "4 4"}" />
        <text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" font-size="11" fill="#64748b">${val}</text>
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
            fill="#16a34a"
            data-tooltip="${escapeHtml(d.hour)}: ${d.count} items collected"
          />
          <text x="${(x + barW / 2).toFixed(1)}" y="${height - 10}" text-anchor="middle" font-size="11" font-weight="600" fill="#475569">${escapeHtml(d.hour)}</text>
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
