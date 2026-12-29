(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});

  SRS.state = {
    activeSection: "overview",
    chartRange: "7c",
    rawChartWindow: "30f",
    alertFilter: "all",
    userSearch: "",
    userRoleFilter: "all",

    auth: {
      status: "checking", // "checking" | "authenticated" | "unauthenticated" | "sample_preview"
      user: null,
      firebaseConfigured: false,
      error: null
    },

    telemetry: {
      mode: "connecting",
      connectionStatus: "updating",
      hasLiveData: false,
      autoRefreshEnabled: false,
      isLoading: true,
      error: null,
      lastSyncedAt: null,
      latestCreatedAt: null,
      lastApiPollAt: null,
      lastSuccessfulUpdateAt: null,
      latestEntryId: null,
      channelName: null,
      rawFeeds: [],
      dailyStats: null,
      dailyHistory: [],
      currentSession: null,
      sessionTotals: null,
      sessionHistory: [],
      inductiveSensorStatus: {
        raw: "",
        label: "Sample Standby",
        badgeClass: "badge-slate"
      }
    },

    cycles: {
      currentCycle: null,
      completedCycles: [],
      allCycles: [],
      cycles7: [],
      cycles30: [],
      cycleChartData: []
    },

    station: {
      name: "Smart Recycling Station — Unit 01",
      location: "UTHM Campus · Faculty Block Lobby",
      controller: "WeMos D1 R2 ESP8266",
      firmware: "v1.4.2",
      wifiRssi: "-58 dBm",
      uptime: "6d 14h 22m",
      sampleIntervalSec: 120,
      thingspeak: {
        channelId: "",
        readKey: "",
        status: "Sample Telemetry Mode"
      },
      thresholds: {
        warningCount: 6,
        criticalCount: 10
      }
    },

    bins: [
      {
        id: "metal",
        name: "Bin 1 – Metal",
        description: "Aluminium cans, tin containers & ferrous/non-ferrous metals",
        count: 428,
        sampleTarget: 650,
        cycleTarget: 10,
        lastUpdatedLabel: "Sample Demo",
        color: "#2786C7",
        badgeClass: "badge-blue",
        sensors: ["FC-51 IR #3"]
      },
      {
        id: "other",
        name: "Bin 2 – Other Recyclables",
        description: "Clean PET plastic bottles, paperboard & glass bottles",
        count: 586,
        sampleTarget: 750,
        cycleTarget: 10,
        lastUpdatedLabel: "Sample Demo",
        color: "#168747",
        badgeClass: "badge-green",
        sensors: ["FC-51 IR #2"]
      },
      {
        id: "general",
        name: "Bin 3 – General Waste",
        description: "Non-recyclable food wrappers, tissues & residual waste",
        count: 312,
        sampleTarget: 740,
        cycleTarget: 10,
        lastUpdatedLabel: "Sample Demo",
        color: "#87939D",
        badgeClass: "badge-grey",
        sensors: ["FC-51 IR #1"]
      }
    ],

    sensors: [
      {
        id: "S-M18",
        name: "M18 Inductive Sensor",
        model: "LJ18A3-8-Z/BX (NPN)",
        pin: "D5 (GPIO14)",
        assignedBin: "Separate metal-detection counter",
        role: "Counts inductive detection events independently from bin item counts",
        reading: "Sample detections: 0",
        health: "Healthy"
      },
      {
        id: "S-IR1",
        name: "FC-51 IR Sensor #1",
        model: "FC-51 Infrared Obstacle",
        pin: "D2",
        assignedBin: "Bin 3 – General Waste",
        role: "General waste item insertion counter",
        reading: "Sample Count: 312",
        health: "Healthy"
      },
      {
        id: "S-IR2",
        name: "FC-51 IR Sensor #2",
        model: "FC-51 Infrared Obstacle",
        pin: "D3",
        assignedBin: "Bin 2 – Other Recyclables",
        role: "Other recyclable item insertion counter",
        reading: "Sample Count: 586",
        health: "Healthy"
      },
      {
        id: "S-IR3",
        name: "FC-51 IR Sensor #3",
        model: "FC-51 Infrared Obstacle",
        pin: "D4",
        assignedBin: "Bin 1 – Metal",
        role: "Metal bin item insertion counter",
        reading: "Sample Count: 428",
        health: "Healthy"
      }
    ],

    history7c: [
      { label: "Batch 1", metal: 52, other: 74, general: 41 },
      { label: "Batch 2", metal: 61, other: 82, general: 45 },
      { label: "Batch 3", metal: 58, other: 79, general: 38 },
      { label: "Batch 4", metal: 67, other: 91, general: 49 },
      { label: "Batch 5", metal: 73, other: 98, general: 52 },
      { label: "Batch 6", metal: 49, other: 68, general: 36 },
      { label: "Batch 7", metal: 68, other: 94, general: 51 }
    ],

    history30c: [
      { label: "Batch 1", metal: 45, other: 62, general: 33 },
      { label: "Batch 2", metal: 50, other: 70, general: 39 },
      { label: "Batch 3", metal: 54, other: 68, general: 42 },
      { label: "Batch 4", metal: 52, other: 74, general: 41 },
      { label: "Batch 5", metal: 61, other: 82, general: 45 },
      { label: "Batch 6", metal: 58, other: 79, general: 38 },
      { label: "Batch 7", metal: 67, other: 91, general: 49 },
      { label: "Batch 8", metal: 73, other: 98, general: 52 },
      { label: "Batch 9", metal: 49, other: 68, general: 36 },
      { label: "Batch 10", metal: 68, other: 94, general: 51 }
    ],

    hourlyActivity: [
      { hour: "08:00", count: 34 },
      { hour: "10:00", count: 78 },
      { hour: "12:00", count: 142 },
      { hour: "14:00", count: 118 },
      { hour: "16:00", count: 96 },
      { hour: "18:00", count: 64 },
      { hour: "20:00", count: 29 }
    ],

    recentActivity: [
      {
        id: "ACT-106",
        binId: "metal",
        binName: "Bin 1 – Metal",
        item: "Aluminium beverage can detected",
        sensor: "FC-51 IR #3 (Bin 1 – Metal); M18 counts detections separately",
        time: "2 mins ago"
      },
      {
        id: "ACT-105",
        binId: "other",
        binName: "Bin 2 – Other Recyclables",
        item: "PET plastic bottle sorted",
        sensor: "FC-51 IR #2",
        time: "9 mins ago"
      },
      {
        id: "ACT-104",
        binId: "general",
        binName: "Bin 3 – General Waste",
        item: "Food wrapper deposited",
        sensor: "FC-51 IR #3",
        time: "18 mins ago"
      },
      {
        id: "ACT-103",
        binId: "other",
        binName: "Bin 2 – Other Recyclables",
        item: "Cardboard cup sleeve sorted",
        sensor: "FC-51 IR #2",
        time: "34 mins ago"
      },
      {
        id: "ACT-102",
        binId: "metal",
        binName: "Bin 1 – Metal",
        item: "Tin food can detected",
        sensor: "FC-51 IR #3 (Bin 1 – Metal); M18 counts detections separately",
        time: "51 mins ago"
      }
    ],

    liveAlerts: [],

    sampleAlerts: [
      {
        id: "ALT-01",
        source: "sample",
        severity: "warning",
        title: "Other Recyclables Bin Above Warning Count (8 items)",
        message: "FC-51 IR #2 sample count reached 8 items in the current uploaded batch (above 6-item warning threshold).",
        binName: "Bin 2 – Other Recyclables",
        timestamp: "Sample · 12 mins ago",
        acknowledged: false,
        resolved: false
      },
      {
        id: "ALT-02",
        source: "sample",
        severity: "critical",
        title: "Metal Bin Critical Count Sample (11 items)",
        message: "Sample demonstration log: Bin 1 – Metal exceeded 10 items per uploaded counting batch.",
        binName: "Bin 1 – Metal",
        timestamp: "Sample · 2 hours ago",
        acknowledged: true,
        resolved: false
      },
      {
        id: "ALT-03",
        source: "sample",
        severity: "info",
        title: "WeMos D1 R2 ESP8266 Sample Heartbeat",
        message: "Controller diagnostics simulated in offline sample preview mode.",
        binName: "WeMos D1 R2 · D2/D3/D4/D5",
        timestamp: "Sample · 4 hours ago",
        acknowledged: true,
        resolved: false
      },
      {
        id: "ALT-04",
        source: "sample",
        severity: "info",
        title: "General Waste Cycle Reset (Sample)",
        message: "Sample baseline reset log after scheduled campus collection.",
        binName: "Bin 3 – General Waste",
        timestamp: "Sample · Today, 8:15 AM",
        acknowledged: true,
        resolved: true
      }
    ],

    alerts: [],

    users: [
      {
        id: "USR-01",
        uid: "USR-01",
        name: "Khairul Anuar",
        email: "admin.station@uthm.edu.my",
        role: "admin",
        department: "UTHM BIW33803 Team",
        lastActive: "Sample Preview",
        status: "active",
        initials: "KA"
      },
      {
        id: "USR-02",
        uid: "USR-02",
        name: "Farah Izzati",
        email: "staff.ops@uthm.edu.my",
        role: "staff",
        department: "UTHM Campus Facilities",
        lastActive: "Sample Preview",
        status: "active",
        initials: "FI"
      },
      {
        id: "USR-03",
        uid: "USR-03",
        name: "Encik Razak",
        email: "razak.collection@uthm.edu.my",
        role: "staff",
        department: "Campus Waste Collection",
        lastActive: "Sample Preview",
        status: "active",
        initials: "ER"
      }
    ]
  };

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  SRS.sampleSnapshot = {
    bins: clone(SRS.state.bins),
    sensors: clone(SRS.state.sensors),
    history7c: clone(SRS.state.history7c),
    history30c: clone(SRS.state.history30c),
    hourlyActivity: clone(SRS.state.hourlyActivity),
    recentActivity: clone(SRS.state.recentActivity),
    sampleUsers: clone(SRS.state.users)
  };

  SRS.state.alerts = SRS.state.sampleAlerts;

  SRS.getVisibleAlerts = function () {
    return SRS.state.auth.status === "authenticated"
      ? SRS.state.liveAlerts
      : SRS.state.sampleAlerts;
  };

  SRS.syncVisibleAlerts = function () {
    SRS.state.alerts = SRS.getVisibleAlerts();
  };

  SRS.setLiveAlerts = function (alerts) {
    SRS.state.liveAlerts = Array.isArray(alerts) ? alerts : [];
    SRS.syncVisibleAlerts();
  };

  SRS.restoreSampleUsers = function () {
    SRS.state.users = clone(SRS.sampleSnapshot.sampleUsers);
  };

  SRS.applySettingsFromFirestore = function (cfg) {
    if (!cfg || typeof cfg !== "object") return;
    if (cfg.stationName) SRS.state.station.name = cfg.stationName;
    if (cfg.location) SRS.state.station.location = cfg.location;
    if (cfg.controller) SRS.state.station.controller = cfg.controller;
    SRS.state.station.sampleIntervalSec = 120;
    if (cfg.thingspeak) {
      SRS.state.station.thingspeak.channelId = cfg.thingspeak.channelId || "";
      SRS.state.station.thingspeak.readKey = cfg.thingspeak.readKey || "";
    }
    if (cfg.thresholds) {
      const warn = Number(cfg.thresholds.warningCount) || 6;
      const crit = Number(cfg.thresholds.criticalCount) || 10;
      SRS.state.station.thresholds.warningCount = warn;
      SRS.state.station.thresholds.criticalCount = crit > warn ? crit : warn + 1;
      SRS.state.bins.forEach((b) => {
        b.cycleTarget = SRS.state.station.thresholds.criticalCount;
      });
    }
  };

  SRS.clearSensitiveStationConfig = function () {
    SRS.state.station.thingspeak.channelId = "";
    SRS.state.station.thingspeak.readKey = "";
    SRS.state.station.thingspeak.status = "Sample Telemetry Mode";
    SRS.state.station.thresholds.warningCount = 6;
    SRS.state.station.thresholds.criticalCount = 10;
    SRS.state.bins.forEach((b) => {
      b.cycleTarget = 10;
    });
  };

  SRS.restoreSampleData = function (mode = "sample", errorMessage = null, options = {}) {
    SRS.state.bins = clone(SRS.sampleSnapshot.bins);
    SRS.state.sensors = clone(SRS.sampleSnapshot.sensors);
    SRS.state.history7c = clone(SRS.sampleSnapshot.history7c);
    SRS.state.history30c = clone(SRS.sampleSnapshot.history30c);
    SRS.state.hourlyActivity = clone(SRS.sampleSnapshot.hourlyActivity);
    SRS.state.recentActivity = clone(SRS.sampleSnapshot.recentActivity);

    if (mode !== "fallback" && !options.preserveCredentials) {
      SRS.clearSensitiveStationConfig();
    }

    SRS.state.telemetry.mode = mode;
    SRS.state.telemetry.connectionStatus = mode === "fallback" ? "error" : "sample";
    SRS.state.telemetry.hasLiveData = false;
    SRS.state.telemetry.isLoading = false;
    SRS.state.telemetry.error = errorMessage;
    SRS.state.telemetry.lastSyncedAt = null;
    SRS.state.telemetry.latestCreatedAt = null;
    SRS.state.telemetry.lastApiPollAt = null;
    SRS.state.telemetry.lastSuccessfulUpdateAt = null;
    SRS.state.telemetry.latestEntryId = null;
    SRS.state.telemetry.channelName = null;
    SRS.state.telemetry.rawFeeds = [];
    SRS.state.telemetry.dailyStats = null;
    SRS.state.telemetry.dailyHistory = [];
    SRS.state.telemetry.currentSession = null;
    SRS.state.telemetry.sessionTotals = null;
    SRS.state.telemetry.sessionHistory = [];
    SRS.state.telemetry.inductiveSensorStatus = {
      raw: "0", count: 0, label: "0 detections", badgeClass: "badge-slate"
    };
    SRS.state.cycles = {
      currentCycle: null,
      completedCycles: [],
      allCycles: [],
      cycles7: [],
      cycles30: [],
      cycleChartData: []
    };
    SRS.state.station.thingspeak.status =
      mode === "fallback" ? "Connection Error (Fallback)" : "Sample Telemetry Mode";
  };

  SRS.applyThingSpeakData = function (tsData) {
    const f = tsData.latestFields;
    const bin1Card = SRS.state.bins.find((b) => b.id === "metal");
    const bin2Card = SRS.state.bins.find((b) => b.id === "other");
    const bin3Card = SRS.state.bins.find((b) => b.id === "general");
    if (bin1Card) {
      bin1Card.count = f.metalCount;
      bin1Card.cycleTarget = SRS.state.station.thresholds.criticalCount;
      bin1Card.lastUpdatedLabel = `Entry #${tsData.latestEntryId}`;
    }
    if (bin2Card) {
      bin2Card.count = f.otherCount;
      bin2Card.cycleTarget = SRS.state.station.thresholds.criticalCount;
      bin2Card.lastUpdatedLabel = `Entry #${tsData.latestEntryId}`;
    }
    if (bin3Card) {
      bin3Card.count = f.generalCount;
      bin3Card.cycleTarget = SRS.state.station.thresholds.criticalCount;
      bin3Card.lastUpdatedLabel = `Entry #${tsData.latestEntryId}`;
    }
    const sensorMap = {
      "S-M18": { reading: `Field 4: ${f.inductiveSensorStatus.label}`, health: "Healthy" },
      "S-IR1": { reading: `Field 1 (Bin 3 – General Waste): ${f.generalCount}`, health: "Healthy" },
      "S-IR2": { reading: `Field 2 (Bin 2 – Other Recyclables): ${f.otherCount}`, health: "Healthy" },
      "S-IR3": { reading: `Field 3 (Bin 1 – Metal): ${f.metalCount}`, health: "Healthy" }
    };

    SRS.state.sensors.forEach((s) => {
      if (sensorMap[s.id]) {
        s.reading = sensorMap[s.id].reading;
        s.health = sensorMap[s.id].health;
      }
    });

    if (tsData.cycles) {
      SRS.state.cycles = tsData.cycles;
      SRS.state.history7c = tsData.cycles.cycles7 || [];
      SRS.state.history30c = tsData.cycles.cycles30 || [];
    }
    if (tsData.hourlyActivity.length > 0) SRS.state.hourlyActivity = tsData.hourlyActivity;
    if (tsData.recentActivity.length > 0) SRS.state.recentActivity = tsData.recentActivity;

    SRS.state.telemetry.mode = "live";
    SRS.state.telemetry.connectionStatus = "connected";
    SRS.state.telemetry.hasLiveData = true;
    SRS.state.telemetry.isLoading = false;
    SRS.state.telemetry.error = null;
    const pollTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    SRS.state.telemetry.lastSyncedAt = tsData.latestFormattedTime;
    SRS.state.telemetry.latestCreatedAt = tsData.latestCreatedAt || null;
    SRS.state.telemetry.lastApiPollAt = pollTime;
    SRS.state.telemetry.lastSuccessfulUpdateAt = pollTime;
    SRS.state.telemetry.latestEntryId = tsData.latestEntryId;
    SRS.state.telemetry.channelName = tsData.channelName;
    SRS.state.telemetry.rawFeeds = tsData.feeds || [];
    SRS.state.telemetry.dailyStats = tsData.dailyTotals || null;
    SRS.state.telemetry.dailyHistory = tsData.dailyHistory || [];
    SRS.state.telemetry.currentSession = tsData.currentSession || null;
    SRS.state.telemetry.sessionTotals = tsData.sessionTotals || null;
    SRS.state.telemetry.sessionHistory = tsData.sessionHistory || [];
    SRS.state.telemetry.inductiveSensorStatus = f.inductiveSensorStatus;
    SRS.state.station.thingspeak.status = `Connected (#${tsData.channelId})`;
  };

  SRS.formatDurationAgo = function (ageMs) {
    if (!Number.isFinite(ageMs) || ageMs < 0) return "Just now";
    const totalSec = Math.floor(ageMs / 1000);
    if (totalSec < 60) return `${totalSec}s ago`;
    const totalMin = Math.floor(totalSec / 60);
    if (totalMin < 60) return `${totalMin}m ago`;
    const totalHours = Math.floor(totalMin / 60);
    const remMin = totalMin % 60;
    if (totalHours < 24) return remMin > 0 ? `${totalHours}h ${remMin}m ago` : `${totalHours}h ago`;
    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return remHours > 0 ? `${days}d ${remHours}h ago` : `${days}d ago`;
  };

  SRS.getTelemetryFreshness = function (latestCreatedAt, nowMs = Date.now()) {
    if (!latestCreatedAt) {
      return {
        status: "unknown",
        label: "No Live Feed",
        ageLabel: "—",
        badgeClass: "badge-grey",
        isStale: false
      };
    }

    const feedMs = Date.parse(latestCreatedAt);
    if (!Number.isFinite(feedMs)) {
      return {
        status: "unknown",
        label: "Timestamp Unknown",
        ageLabel: "—",
        badgeClass: "badge-grey",
        isStale: true
      };
    }

    const ageMs = Math.max(0, nowMs - feedMs);
    const ageLabel = SRS.formatDurationAgo(ageMs);

    // Firmware uploads a counting batch every 120s; allow a 3m freshness window including retry delay.
    if (ageMs <= 180000) {
      return {
        status: "live",
        label: `Live (${ageLabel})`,
        ageLabel,
        badgeClass: "badge-green",
        isStale: false
      };
    }
    if (ageMs <= 900000) {
      return {
        status: "delayed",
        label: `Delayed (${ageLabel})`,
        ageLabel,
        badgeClass: "badge-amber",
        isStale: true
      };
    }
    return {
      status: "stale",
      label: `Stale (${ageLabel})`,
      ageLabel,
      badgeClass: "badge-orange",
      isStale: true
    };
  };

  SRS.getMetrics = function () {
    const bin1 = SRS.state.bins[0];
    const bin2 = SRS.state.bins[1];
    const bin3 = SRS.state.bins[2];
    const telemetry = SRS.state.telemetry;
    const thresholds = SRS.state.station.thresholds || { warningCount: 6, criticalCount: 10 };

    const metalCount = bin1 ? bin1.count : 0;
    const otherCount = bin2 ? bin2.count : 0;
    const generalCount = bin3 ? bin3.count : 0;
    const totalItems = metalCount + otherCount + generalCount;
    const recyclableItems = metalCount + otherCount;
    const recyclingRate =
      totalItems > 0 ? ((recyclableItems / totalItems) * 100).toFixed(1) : "0";

    const visibleAlerts = SRS.getVisibleAlerts();
    const activeAlerts = visibleAlerts.filter((a) => !a.resolved).length;

    const attentionBins = SRS.state.bins
      .map((bin) => {
        if (bin.count >= thresholds.criticalCount) {
          return { ...bin, severity: "critical", threshold: thresholds.criticalCount };
        }
        if (bin.count >= thresholds.warningCount) {
          return { ...bin, severity: "warning", threshold: thresholds.warningCount };
        }
        return null;
      })
      .filter(Boolean);

    const freshness =
      telemetry.mode === "live"
        ? SRS.getTelemetryFreshness(telemetry.latestCreatedAt)
        : {
            status: telemetry.connectionStatus === "error" ? "error" : "sample",
            label: telemetry.connectionStatus === "error" ? "Connection Error" : "Sample Mode",
            ageLabel: "—",
            badgeClass: telemetry.connectionStatus === "error" ? "badge-red" : "badge-amber",
            isStale: false
          };

    const isConfirmedLive = telemetry.mode === "live" && freshness.status === "live";
    const isDelayedLive = telemetry.mode === "live" && freshness.status === "delayed";
    const isStaleLive =
      telemetry.mode === "live" &&
      (freshness.status === "stale" || (freshness.status === "unknown" && freshness.isStale));
    const liveAttentionBins = isConfirmedLive ? attentionBins : [];

    // SDG 11.6 diversion metrics across completed uploaded batches in live mode
    const allCycles = SRS.state.cycles.allCycles || [];
    const sdgMetalTotal = telemetry.hasLiveData && allCycles.length > 0
      ? allCycles.reduce((acc, c) => acc + (c.metal || 0), 0)
      : metalCount;
    const sdgOtherTotal = telemetry.hasLiveData && allCycles.length > 0
      ? allCycles.reduce((acc, c) => acc + (c.other || 0), 0)
      : otherCount;
    const sdgGeneralTotal = telemetry.hasLiveData && allCycles.length > 0
      ? allCycles.reduce((acc, c) => acc + (c.general || 0), 0)
      : generalCount;
    const sdgRecyclableTotal = sdgMetalTotal + sdgOtherTotal;
    const sdgTotalRecorded = sdgRecyclableTotal + sdgGeneralTotal;
    const sdgDiversionRate =
      sdgTotalRecorded > 0 ? ((sdgRecyclableTotal / sdgTotalRecorded) * 100).toFixed(1) : "0.0";

    return {
      totalItems,
      metalCount,
      otherCount,
      generalCount,
      recyclableItems,
      recyclingRate,
      activeAlerts,
      attentionBins,
      liveAttentionBins,
      freshness,
      isConfirmedLive,
      isDelayedLive,
      isStaleLive,
      thresholds,
      sdg: {
        metalTotal: sdgMetalTotal,
        otherTotal: sdgOtherTotal,
        generalTotal: sdgGeneralTotal,
        recyclableTotal: sdgRecyclableTotal,
        totalRecorded: sdgTotalRecorded,
        diversionRate: sdgDiversionRate,
        cycleCount: telemetry.hasLiveData ? allCycles.length : 0
      },
      inductiveSensorStatus: telemetry.inductiveSensorStatus
    };
  };
})(window);
