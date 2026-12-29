(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});
  const channelFeedStore = new Map();

  function parseNumericField(raw, fallback = null) {
    if (raw === null || raw === undefined || String(raw).trim() === "") return fallback;
    const num = Number.parseFloat(String(raw).trim());
    return Number.isFinite(num) ? num : fallback;
  }

  /**
   * Field 4 is an M18 inductive detection-event counter, not a binary status.
   */
  function formatInductiveStatus(raw) {
    if (raw === null || raw === undefined || String(raw).trim() === "") {
      return { raw: "", count: null, label: "Unavailable", badgeClass: "badge-slate" };
    }
    const count = Math.max(0, Math.round(parseNumericField(raw, 0)));
    return { raw: String(count), count, label: `${count} detection${count === 1 ? "" : "s"}`, badgeClass: count > 0 ? "badge-teal" : "badge-slate" };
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
   * One successful firmware upload is one counting batch. Counters reset only
   * after HTTP 200; failed uploads retain counts for the next successful batch.
   */
  function analyzeCycles(allFeeds) {
    const completedCycles = allFeeds.map((feed, index) => {
      const general = Math.max(0, Math.round(parseNumericField(feed.field1, 0)));
      const other = Math.max(0, Math.round(parseNumericField(feed.field2, 0)));
      const metal = Math.max(0, Math.round(parseNumericField(feed.field3, 0)));
      const inductiveCount = Math.max(0, Math.round(parseNumericField(feed.field4, 0)));
      const total = general + other + metal;
      const recyclingRate = total > 0 ? (((metal + other) / total) * 100).toFixed(1) : "0";
      const previous = allFeeds[index - 1];
      const elapsedSec = previous ? Math.max(0, Math.round((Date.parse(feed.created_at) - Date.parse(previous.created_at)) / 1000)) : null;
      return {
        cycleNumber: index + 1, label: `Batch ${index + 1}`, isCompleted: true, status: "Uploaded",
        metal, other, general, inductiveCount, total, recyclingRate,
        readingCount: 1, expectedReadings: 1, progressPercent: 100, elapsedSec,
        startEntryId: feed.entry_id, endEntryId: feed.entry_id,
        startTime: feed.created_at, endTime: feed.created_at,
        timeWindow: formatTimeOnly(feed.created_at), hasData: true
      };
    });
    return { completedCycles, currentCycle: null, allCycles: completedCycles,
      cycles7: completedCycles.slice(-7), cycles30: completedCycles.slice(-30),
      cycleChartData: completedCycles.slice(-12) };
  }

  // Aggregate uploaded batch counts for the browser's current local calendar day.
  // Each ThingSpeak feed is one successfully uploaded firmware counting batch.
  function buildDailyTotals(feeds, now = new Date()) {
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    const totals = { metal: 0, other: 0, general: 0, total: 0, recyclable: 0, batches: 0 };

    feeds.forEach((feed) => {
      const createdAt = new Date(feed.created_at);
      if (Number.isNaN(createdAt.getTime()) ||
          createdAt.getFullYear() !== year ||
          createdAt.getMonth() !== month ||
          createdAt.getDate() !== day) return;

      const general = Math.max(0, Math.round(parseNumericField(feed.field1, 0)));
      const other = Math.max(0, Math.round(parseNumericField(feed.field2, 0)));
      const metal = Math.max(0, Math.round(parseNumericField(feed.field3, 0)));

      totals.general += general;
      totals.other += other;
      totals.metal += metal;
      totals.total += general + other + metal;
      totals.recyclable += metal + other;
      totals.batches += 1;
    });

    totals.recyclingRate = totals.total > 0
      ? ((totals.recyclable / totals.total) * 100).toFixed(1)
      : "0";
    totals.dateLabel = now.toLocaleDateString(undefined, {
      day: "numeric", month: "short", year: "numeric"
    });
    return totals;
  }

  // Build per-day history from the fetched ThingSpeak counting batches.
  function buildDailyHistory(feeds) {
    const byDay = new Map();
    feeds.forEach((feed) => {
      const date = new Date(feed.created_at);
      if (Number.isNaN(date.getTime())) return;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      if (!byDay.has(key)) byDay.set(key, { dateKey: key, dateLabel: date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }), metal: 0, other: 0, general: 0, total: 0, recyclable: 0, batches: 0 });
      const day = byDay.get(key);
      const general = Math.max(0, Math.round(parseNumericField(feed.field1, 0)));
      const other = Math.max(0, Math.round(parseNumericField(feed.field2, 0)));
      const metal = Math.max(0, Math.round(parseNumericField(feed.field3, 0)));
      day.general += general; day.other += other; day.metal += metal;
      day.total += general + other + metal; day.recyclable += metal + other; day.batches += 1;
    });
    return Array.from(byDay.values()).sort((a, b) => b.dateKey.localeCompare(a.dateKey)).map((day) => ({
      ...day, recyclingRate: day.total > 0 ? ((day.recyclable / day.total) * 100).toFixed(1) : "0"
    }));
  }
  function buildHourlyActivity(feeds) {
    const byHour = new Map();
    feeds.forEach((feed) => {
      const date = new Date(feed.created_at);
      if (Number.isNaN(date.getTime())) return;
      const label = `${String(date.getHours()).padStart(2, "0")}:00`;
      const items = Math.max(0, Math.round(parseNumericField(feed.field1, 0))) +
        Math.max(0, Math.round(parseNumericField(feed.field2, 0))) +
        Math.max(0, Math.round(parseNumericField(feed.field3, 0)));
      byHour.set(label, (byHour.get(label) || 0) + items);
    });
    return Array.from(byHour.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([hour, count]) => ({ hour, count }));
  }

  function buildRecentActivity(feeds) {
    return feeds.slice(-6).reverse().map((feed) => {
      const general = Math.max(0, Math.round(parseNumericField(feed.field1, 0)));
      const other = Math.max(0, Math.round(parseNumericField(feed.field2, 0)));
      const metal = Math.max(0, Math.round(parseNumericField(feed.field3, 0)));
      const total = general + other + metal;
      const inductive = formatInductiveStatus(feed.field4);
      return {
        id: `TS-${feed.entry_id}`, binId: "general", binName: "Counting Period Upload",
        item: `Entry #${feed.entry_id} · General: ${general} · Other: ${other} · Metal: ${metal} · Total: ${total}`,
        sensor: `M18 Inductive detections: ${inductive.label}`, time: formatShortTime(feed.created_at)
      };
    });
  }

  SRS.thingspeak = {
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
      const generalCount = Math.max(0, Math.round(parseNumericField(latest.field1, 0)));
      const otherCount = Math.max(0, Math.round(parseNumericField(latest.field2, 0)));
      const metalCount = Math.max(0, Math.round(parseNumericField(latest.field3, 0)));
      const inductiveSensorStatus = formatInductiveStatus(latest.field4);
      const totalItems = generalCount + otherCount + metalCount;
      const recyclingRate = totalItems > 0 ? (((metalCount + otherCount) / totalItems) * 100).toFixed(1) : "0";
      const latestFields = { generalCount, otherCount, metalCount, totalItems, recyclingRate, inductiveSensorStatus };

      const cycles = analyzeCycles(allFeeds);
      const dailyTotals = buildDailyTotals(allFeeds);
      const dailyHistory = buildDailyHistory(allFeeds);
      const hourlyActivity = buildHourlyActivity(allFeeds);
      const recentActivity = buildRecentActivity(allFeeds);

      const normalizedFeeds = allFeeds.map((feed) => ({
        entry_id: feed.entry_id,
        created_at: feed.created_at,
        field1: Math.max(0, Math.round(parseNumericField(feed.field1, 0))),
        field2: Math.max(0, Math.round(parseNumericField(feed.field2, 0))),
        field3: Math.max(0, Math.round(parseNumericField(feed.field3, 0))),
        field4: Math.max(0, Math.round(parseNumericField(feed.field4, 0))),
        field4Status: formatInductiveStatus(feed.field4)
      }));

      return {
        channelId: resolvedChannelId,
        channelName: payload.channel && payload.channel.name ? payload.channel.name : `Channel #${cleanId}`,
        latestEntryId: latest.entry_id,
        latestCreatedAt: latest.created_at,
        latestFormattedTime: formatShortTime(latest.created_at),
        totalEntriesFetched: allFeeds.length,
        latestFields,
        dailyTotals,
        dailyHistory,
        feeds: normalizedFeeds,
        cycles,
        hourlyActivity,
        recentActivity
      };
    }
  };
})(window);
