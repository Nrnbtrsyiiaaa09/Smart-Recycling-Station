(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});
  const STORAGE_KEY = "srs_thingspeak_config";
  const channelFeedStore = new Map();

  function parseNumericField(raw, fallback = null) {
    if (raw === null || raw === undefined || String(raw).trim() === "") return fallback;
    const num = Number.parseFloat(String(raw).trim());
    return Number.isFinite(num) ? num : fallback;
  }

  /**
   * Interprets Field 4 (M18 Inductive Sensor):
   * 1 = Metal Detected, 0 = Standby (No Metal)
   */
  function formatInductiveStatus(raw) {
    if (raw === null || raw === undefined || String(raw).trim() === "") {
      return {
        raw: "",
        isDetected: false,
        label: "Unavailable",
        badgeClass: "badge-slate"
      };
    }

    const text = String(raw).trim();
    if (text === "1") {
      return {
        raw: "1",
        isDetected: true,
        label: "Metal Detected",
        badgeClass: "badge-teal"
      };
    }
    if (text === "0") {
      return {
        raw: "0",
        isDetected: false,
        label: "Standby (No Metal)",
        badgeClass: "badge-slate"
      };
    }

    return {
      raw: text,
      isDetected: false,
      label: `Status: ${text}`,
      badgeClass: "badge-amber"
    };
  }

  function formatShortTime(isoString) {
    if (!isoString) return "Unknown time";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function mergeChannelFeeds(channelId, incomingFeeds) {
    const storeKey = String(channelId);
    let feedMap = channelFeedStore.get(storeKey);
    if (!feedMap) {
      feedMap = new Map();
      channelFeedStore.set(storeKey, feedMap);
    }

    incomingFeeds.forEach((feed) => {
      if (!feed || feed.entry_id === undefined || feed.entry_id === null) return;
      const entryKey = String(feed.entry_id);
      if (!feedMap.has(entryKey)) {
        feedMap.set(entryKey, feed);
      }
    });

    return Array.from(feedMap.values()).sort((a, b) => {
      const ta = Date.parse(a.created_at);
      const tb = Date.parse(b.created_at);
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
        return ta - tb;
      }
      return Number(a.entry_id) - Number(b.entry_id);
    });
  }

  function formatTimeOnly(isoString) {
    if (!isoString) return "—";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return isoString;
    return date.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  /**
   * Groups chronological ThingSpeak feeds into 2-minute counting cycles.
   * A new cycle begins whenever any cumulative bin counter resets (drops below the previous reading).
   */
  function analyzeCycles(allFeeds) {
    const completedCycles = [];
    let currentEntries = [];

    function finalizeCycle(entries, cycleNumber, isCompleted) {
      const first = entries[0];
      const last = entries[entries.length - 1];
      const total = last.f1 + last.f2 + last.f3;
      const recyclingRate = total > 0 ? (((last.f1 + last.f2) / total) * 100).toFixed(1) : "0";
      const elapsedSec = Math.max(
        0,
        Math.round((Date.parse(last.created_at) - Date.parse(first.created_at)) / 1000)
      );
      const expectedReadings = 6; // 6 uploads x 20s = 120s cycle
      const progressPercent = isCompleted
        ? 100
        : Math.min(100, Math.round((entries.length / expectedReadings) * 100));

      return {
        cycleNumber,
        label: isCompleted ? `Cycle ${cycleNumber}` : `Cycle ${cycleNumber} (Live)`,
        isCompleted,
        status: isCompleted ? "Completed" : "In Progress",
        metal: last.f1,
        other: last.f2,
        general: last.f3,
        total,
        recyclingRate,
        readingCount: entries.length,
        expectedReadings,
        progressPercent,
        elapsedSec,
        startEntryId: first.entry_id,
        endEntryId: last.entry_id,
        startTime: first.created_at,
        endTime: last.created_at,
        timeWindow: `${formatTimeOnly(first.created_at)} – ${formatTimeOnly(last.created_at)}`,
        hasData: true
      };
    }

    allFeeds.forEach((feed) => {
      const f1 = Math.max(0, Math.round(parseNumericField(feed.field1, 0)));
      const f2 = Math.max(0, Math.round(parseNumericField(feed.field2, 0)));
      const f3 = Math.max(0, Math.round(parseNumericField(feed.field3, 0)));

      if (currentEntries.length > 0) {
        const prev = currentEntries[currentEntries.length - 1];
        const isCounterReset = f1 < prev.f1 || f2 < prev.f2 || f3 < prev.f3;
        if (isCounterReset) {
          completedCycles.push(finalizeCycle(currentEntries, completedCycles.length + 1, true));
          currentEntries = [];
        }
      }

      currentEntries.push({
        entry_id: feed.entry_id,
        created_at: feed.created_at,
        f1,
        f2,
        f3,
        f4: feed.field4
      });
    });

    const currentCycle =
      currentEntries.length > 0
        ? finalizeCycle(currentEntries, completedCycles.length + 1, false)
        : null;

    const allCycles = currentCycle ? [...completedCycles, currentCycle] : [...completedCycles];
    const cycles7 = completedCycles.slice(-7);
    const cycles30 = completedCycles.slice(-30);
    const cycleChartData = completedCycles.slice(-12);

    return {
      completedCycles,
      currentCycle,
      allCycles,
      cycles7,
      cycles30,
      cycleChartData
    };
  }

  function buildHourlyActivity(feeds) {
    const byHour = new Map();

    feeds.forEach((feed) => {
      const date = new Date(feed.created_at);
      if (Number.isNaN(date.getTime())) return;
      const hourNum = date.getHours();
      const label = `${String(hourNum).padStart(2, "0")}:00`;
      const prev = byHour.get(label) || 0;
      byHour.set(label, prev + 1);
    });

    return Array.from(byHour.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([hour, count]) => ({ hour, count }));
  }

  function buildRecentActivity(feeds) {
    const newest = feeds.slice(-6).reverse();
    return newest.map((feed) => {
      const f1 = Math.max(0, Math.round(parseNumericField(feed.field1, 0)));
      const f2 = Math.max(0, Math.round(parseNumericField(feed.field2, 0)));
      const f3 = Math.max(0, Math.round(parseNumericField(feed.field3, 0)));
      const total = f1 + f2 + f3;
      const inductiveStatus = formatInductiveStatus(feed.field4);

      let binId = "other";
      let binName = "ThingSpeak Telemetry";

      if (inductiveStatus.isDetected || (f1 >= f2 && f1 >= f3 && f1 > 0)) {
        binId = "metal";
        binName = "Bin 1 – Metal";
      } else if (f2 >= f1 && f2 >= f3 && f2 > 0) {
        binId = "other";
        binName = "Bin 2 – Other Recyclables";
      } else if (f3 > 0) {
        binId = "general";
        binName = "Bin 3 – General Waste";
      }

      return {
        id: `TS-${feed.entry_id}`,
        binId,
        binName,
        item: `Entry #${feed.entry_id} · Bin 1: ${f1} · Bin 2: ${f2} · Bin 3: ${f3} · Total: ${total}`,
        sensor: `M18 Inductive Sensor: ${inductiveStatus.label}`,
        time: formatShortTime(feed.created_at)
      };
    });
  }

  SRS.thingspeak = {
    loadConfig: function () {
      try {
        const raw = global.localStorage.getItem(STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return {
          channelId: String(parsed.channelId || "").trim(),
          readKey: String(parsed.readKey || "").trim(),
          useLive: Boolean(parsed.useLive),
          sampleIntervalSec: Number(parsed.sampleIntervalSec) || 15
        };
      } catch (_err) {
        return null;
      }
    },

    saveConfig: function (config) {
      try {
        global.localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            channelId: String(config.channelId || "").trim(),
            readKey: String(config.readKey || "").trim(),
            useLive: Boolean(config.useLive),
            sampleIntervalSec: Number(config.sampleIntervalSec) || 15
          })
        );
      } catch (_err) {
        // Ignore storage quota or private browsing errors
      }
    },

    clearConfig: function () {
      try {
        global.localStorage.removeItem(STORAGE_KEY);
      } catch (_err) {
        // Ignore storage errors
      }
    },

    fetchChannelData: async function ({ channelId, readKey, days = 30, results = 8000 }) {
      const cleanId = String(channelId || "").trim();
      if (!cleanId) {
        throw new Error("Missing ThingSpeak Channel ID. Configure it in Settings.");
      }

      const params = new URLSearchParams({
        days: String(days),
        results: String(results)
      });
      const cleanKey = String(readKey || "").trim();
      if (cleanKey) {
        params.set("api_key", cleanKey);
      }

      const url = `https://api.thingspeak.com/channels/${encodeURIComponent(cleanId)}/feeds.json?${params.toString()}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      let response;
      try {
        response = await fetch(url, {
          method: "GET",
          headers: { Accept: "application/json" },
          signal: controller.signal
        });
      } catch (err) {
        if (err && err.name === "AbortError") {
          throw new Error("ThingSpeak request timed out after 10 seconds.");
        }
        throw new Error("Network error reaching api.thingspeak.com.");
      } finally {
        clearTimeout(timeoutId);
      }

      if (!response.ok) {
        if (response.status === 401 || response.status === 403 || response.status === 400) {
          throw new Error(`ThingSpeak rejected credentials or request (HTTP ${response.status}). Check your Read API Key and Channel ID.`);
        }
        if (response.status === 404) {
          throw new Error(`ThingSpeak channel "${cleanId}" was not found (HTTP 404).`);
        }
        throw new Error(`ThingSpeak API returned HTTP ${response.status}.`);
      }

      const payload = await response.json();
      if (!payload || !Array.isArray(payload.feeds)) {
        throw new Error("Unexpected response format from ThingSpeak Read API.");
      }

      const resolvedChannelId =
        payload.channel && payload.channel.id ? String(payload.channel.id) : cleanId;
      const allFeeds = mergeChannelFeeds(resolvedChannelId, payload.feeds);

      if (allFeeds.length === 0) {
        throw new Error("ThingSpeak channel is reachable, but it has 0 entries so far.");
      }

      const latest = allFeeds[allFeeds.length - 1];
      const bin1Count = Math.max(0, Math.round(parseNumericField(latest.field1, 0)));
      const bin2Count = Math.max(0, Math.round(parseNumericField(latest.field2, 0)));
      const bin3Count = Math.max(0, Math.round(parseNumericField(latest.field3, 0)));
      const totalItems = bin1Count + bin2Count + bin3Count;
      const recyclingRate =
        totalItems > 0 ? (((bin1Count + bin2Count) / totalItems) * 100).toFixed(1) : "0";
      const inductiveSensorStatus = formatInductiveStatus(latest.field4);

      const latestFields = {
        bin1Count,
        bin2Count,
        bin3Count,
        totalItems,
        recyclingRate,
        inductiveSensorStatus
      };

      const cycles = analyzeCycles(allFeeds);
      const hourlyActivity = buildHourlyActivity(allFeeds);
      const recentActivity = buildRecentActivity(allFeeds);

      return {
        channelId: resolvedChannelId,
        channelName: payload.channel && payload.channel.name ? payload.channel.name : `Channel #${cleanId}`,
        latestEntryId: latest.entry_id,
        latestCreatedAt: latest.created_at,
        latestFormattedTime: formatShortTime(latest.created_at),
        totalEntriesFetched: allFeeds.length,
        latestFields,
        cycles,
        hourlyActivity,
        recentActivity
      };
    }
  };
})(window);
