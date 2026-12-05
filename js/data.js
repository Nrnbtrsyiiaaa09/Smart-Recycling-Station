(function (global) {
  "use strict";

  const SRS = (global.SRS = global.SRS || {});

  SRS.state = {
    activeSection: "overview",
    chartRange: "7c",
    alertFilter: "all",
    userSearch: "",
    userRoleFilter: "all",

    telemetry: {
      mode: "sample", // "sample" | "live" | "fallback"
      connectionStatus: "sample", // "sample" | "connected" | "updating" | "error"
      hasLiveData: false,
      autoRefreshEnabled: false,
      isLoading: false,
      error: null,
      lastSyncedAt: null,
      lastSuccessfulUpdateAt: null,
      latestEntryId: null,
      channelName: null,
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
      location: "Faculty of Electrical Engineering, Ground Lobby",
      controller: "WeMos D1 R2 ESP8266",
      firmware: "v1.4.2-demo",
      wifiRssi: "-58 dBm",
      uptime: "6d 14h 22m",
      sampleIntervalSec: 15,
      thingspeak: {
        channelId: "",
        readKey: "",
        status: "Sample Telemetry Mode"
      },
      thresholds: {
        warningFill: 75,
        criticalFill: 90
      }
    },

    bins: [
      {
        id: "metal",
        name: "Bin 1 – Metal",
        description: "Aluminium cans, tin containers & ferrous/non-ferrous metals",
        count: 428,
        capacityItems: 650,
        fillPercent: 64,
        estimatedKg: 18.4,
        lastEmptied: "Yesterday, 5:30 PM",
        color: "#0d9488",
        badgeClass: "badge-teal",
        sensors: ["M18 Inductive Sensor", "FC-51 IR #1"]
      },
      {
        id: "other",
        name: "Bin 2 – Other Recyclables",
        description: "Clean PET plastic bottles, paperboard & glass bottles",
        count: 586,
        capacityItems: 750,
        fillPercent: 78,
        estimatedKg: 24.1,
        lastEmptied: "Yesterday, 5:30 PM",
        color: "#16a34a",
        badgeClass: "badge-green",
        sensors: ["FC-51 IR #2"]
      },
      {
        id: "general",
        name: "Bin 3 – General Waste",
        description: "Non-recyclable food wrappers, tissues & residual waste",
        count: 312,
        capacityItems: 740,
        fillPercent: 42,
        estimatedKg: 14.8,
        lastEmptied: "Today, 8:15 AM",
        color: "#64748b",
        badgeClass: "badge-slate",
        sensors: ["FC-51 IR #3"]
      }
    ],

    sensors: [
      {
        id: "S-M18",
        name: "M18 Inductive Sensor",
        model: "LJ18A3-8-Z/BX (NPN)",
        pin: "D5 (GPIO14)",
        assignedBin: "Bin 1 – Metal",
        role: "Metallic object classification",
        reading: "Standby (No Metal)",
        health: "Healthy"
      },
      {
        id: "S-IR1",
        name: "FC-51 IR Sensor #1",
        model: "FC-51 Infrared Obstacle",
        pin: "D1 (GPIO5)",
        assignedBin: "Bin 1 – Metal",
        role: "Entry & high-level fill detection",
        reading: "Clear (LOW)",
        health: "Healthy"
      },
      {
        id: "S-IR2",
        name: "FC-51 IR Sensor #2",
        model: "FC-51 Infrared Obstacle",
        pin: "D2 (GPIO4)",
        assignedBin: "Bin 2 – Other Recyclables",
        role: "Entry & high-level fill detection",
        reading: "Near Threshold (78%)",
        health: "Warning"
      },
      {
        id: "S-IR3",
        name: "FC-51 IR Sensor #3",
        model: "FC-51 Infrared Obstacle",
        pin: "D6 (GPIO12)",
        assignedBin: "Bin 3 – General Waste",
        role: "Entry & high-level fill detection",
        reading: "Clear (LOW)",
        health: "Healthy"
      }
    ],

    history7c: [
      { label: "Cycle 1", metal: 52, other: 74, general: 41 },
      { label: "Cycle 2", metal: 61, other: 82, general: 45 },
      { label: "Cycle 3", metal: 58, other: 79, general: 38 },
      { label: "Cycle 4", metal: 67, other: 91, general: 49 },
      { label: "Cycle 5", metal: 73, other: 98, general: 52 },
      { label: "Cycle 6", metal: 49, other: 68, general: 36 },
      { label: "Cycle 7", metal: 68, other: 94, general: 51 }
    ],

    history30c: [
      { label: "Cycle 1", metal: 45, other: 62, general: 33 },
      { label: "Cycle 2", metal: 50, other: 70, general: 39 },
      { label: "Cycle 3", metal: 54, other: 68, general: 42 },
      { label: "Cycle 4", metal: 52, other: 74, general: 41 },
      { label: "Cycle 5", metal: 61, other: 82, general: 45 },
      { label: "Cycle 6", metal: 58, other: 79, general: 38 },
      { label: "Cycle 7", metal: 67, other: 91, general: 49 },
      { label: "Cycle 8", metal: 73, other: 98, general: 52 },
      { label: "Cycle 9", metal: 49, other: 68, general: 36 },
      { label: "Cycle 10", metal: 68, other: 94, general: 51 }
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
        sensor: "M18 Inductive Sensor + FC-51 IR #1",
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
        sensor: "M18 Inductive Sensor + FC-51 IR #1",
        time: "51 mins ago"
      }
    ],

    alerts: [
      {
        id: "ALT-01",
        severity: "warning",
        title: "Other Recyclables Bin Approaching Capacity (78%)",
        message: "FC-51 IR #2 detected fill level above the 75% warning threshold. Schedule collection soon.",
        source: "FC-51 IR #2 · Other Recyclables",
        time: "12 mins ago",
        acknowledged: false,
        resolved: false
      },
      {
        id: "ALT-02",
        severity: "critical",
        title: "Metal Bin Lid Cycle Jam Cleared (Sample Log)",
        message: "Temporary IR beam obstruction on FC-51 IR #1 lasted 4.2s before auto-clearing.",
        source: "FC-51 IR #1 · Metal Recyclables",
        time: "2 hours ago",
        acknowledged: true,
        resolved: false
      },
      {
        id: "ALT-03",
        severity: "info",
        title: "WeMos D1 R2 ESP8266 Heartbeat Verified",
        message: "Controller diagnostics healthy in demo mode. ThingSpeak cloud sync is paused until API setup.",
        source: "WeMos D1 R2 · GPIO14/D1/D2/D6",
        time: "4 hours ago",
        acknowledged: true,
        resolved: false
      },
      {
        id: "ALT-04",
        severity: "info",
        title: "General Waste Bin Emptied",
        message: "FC-51 IR #3 baseline reset after morning campus collection.",
        source: "Maintenance Crew",
        time: "Today, 8:15 AM",
        acknowledged: true,
        resolved: true
      }
    ],

    users: [
      {
        id: "USR-01",
        name: "Aiman Hakim",
        email: "aiman.hakim@student.uitm.edu.my",
        role: "Admin",
        assignedUnit: "Unit 01 · Engineering Lobby",
        lastActive: "Online (Preview)",
        status: "Active"
      },
      {
        id: "USR-02",
        name: "Dr. Nurul Huda",
        email: "nurul.huda@uitm.edu.my",
        role: "Supervisor",
        assignedUnit: "All Campus Units",
        lastActive: "1 hour ago",
        status: "Active"
      },
      {
        id: "USR-03",
        name: "Farah Izzati",
        email: "farah.izzati@student.uitm.edu.my",
        role: "Operator",
        assignedUnit: "Unit 01 · Engineering Lobby",
        lastActive: "3 hours ago",
        status: "Active"
      },
      {
        id: "USR-04",
        name: "Encik Razak",
        email: "razak.facilities@uitm.edu.my",
        role: "Maintenance",
        assignedUnit: "Faculty Block Collection",
        lastActive: "Today, 8:15 AM",
        status: "Active"
      },
      {
        id: "USR-05",
        name: "Daniel Lim",
        email: "daniel.lim@student.uitm.edu.my",
        role: "Viewer",
        assignedUnit: "Unit 01 · Engineering Lobby",
        lastActive: "2 days ago",
        status: "Inactive"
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
    recentActivity: clone(SRS.state.recentActivity)
  };

  SRS.restoreSampleData = function (mode = "sample", errorMessage = null) {
    SRS.state.bins = clone(SRS.sampleSnapshot.bins);
    SRS.state.sensors = clone(SRS.sampleSnapshot.sensors);
    SRS.state.history7c = clone(SRS.sampleSnapshot.history7c);
    SRS.state.history30c = clone(SRS.sampleSnapshot.history30c);
    SRS.state.hourlyActivity = clone(SRS.sampleSnapshot.hourlyActivity);
    SRS.state.recentActivity = clone(SRS.sampleSnapshot.recentActivity);

    SRS.state.telemetry.mode = mode;
    SRS.state.telemetry.connectionStatus = mode === "fallback" ? "error" : "sample";
    SRS.state.telemetry.hasLiveData = false;
    SRS.state.telemetry.isLoading = false;
    SRS.state.telemetry.error = errorMessage;
    SRS.state.telemetry.lastSyncedAt = null;
    SRS.state.telemetry.lastSuccessfulUpdateAt = null;
    SRS.state.telemetry.latestEntryId = null;
    SRS.state.telemetry.channelName = null;
    SRS.state.telemetry.inductiveSensorStatus = {
      raw: "0",
      isDetected: false,
      label: "Standby (No Metal)",
      badgeClass: "badge-slate"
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

    const bin1Card = SRS.state.bins[0];
    const bin2Card = SRS.state.bins[1];
    const bin3Card = SRS.state.bins[2];

    if (bin1Card) {
      bin1Card.count = f.bin1Count;
      bin1Card.fillPercent = null;
      bin1Card.estimatedKg = null;
      bin1Card.lastEmptied = `Entry #${tsData.latestEntryId}`;
    }
    if (bin2Card) {
      bin2Card.count = f.bin2Count;
      bin2Card.fillPercent = null;
      bin2Card.estimatedKg = null;
      bin2Card.lastEmptied = `Entry #${tsData.latestEntryId}`;
    }
    if (bin3Card) {
      bin3Card.count = f.bin3Count;
      bin3Card.fillPercent = null;
      bin3Card.estimatedKg = null;
      bin3Card.lastEmptied = `Entry #${tsData.latestEntryId}`;
    }

    const sensorMap = {
      "S-M18": {
        reading: `${f.inductiveSensorStatus.label} (${f.inductiveSensorStatus.raw || "N/A"})`,
        health: "Healthy"
      },
      "S-IR1": {
        reading: `Field 1 (Bin 1): ${f.bin1Count}`,
        health: "Healthy"
      },
      "S-IR2": {
        reading: `Field 2 (Bin 2): ${f.bin2Count}`,
        health: "Healthy"
      },
      "S-IR3": {
        reading: `Field 3 (Bin 3): ${f.bin3Count}`,
        health: "Healthy"
      }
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
    SRS.state.telemetry.lastSyncedAt = tsData.latestFormattedTime;
    SRS.state.telemetry.lastSuccessfulUpdateAt = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
    SRS.state.telemetry.latestEntryId = tsData.latestEntryId;
    SRS.state.telemetry.channelName = tsData.channelName;
    SRS.state.telemetry.inductiveSensorStatus = f.inductiveSensorStatus;
    SRS.state.station.thingspeak.status = `Connected (#${tsData.channelId})`;
  };

  SRS.getMetrics = function () {
    const bin1 = SRS.state.bins[0];
    const bin2 = SRS.state.bins[1];
    const bin3 = SRS.state.bins[2];
    const telemetry = SRS.state.telemetry;

    const metalCount = bin1 ? bin1.count : 0;
    const otherCount = bin2 ? bin2.count : 0;
    const generalCount = bin3 ? bin3.count : 0;
    const totalItems = metalCount + otherCount + generalCount;
    const recyclableItems = metalCount + otherCount;
    const recyclingRate =
      totalItems > 0 ? ((recyclableItems / totalItems) * 100).toFixed(1) : "0";
    const activeAlerts = SRS.state.alerts.filter((a) => !a.resolved).length;

    return {
      totalItems,
      metalCount,
      otherCount,
      generalCount,
      recyclableItems,
      recyclingRate,
      activeAlerts,
      inductiveSensorStatus: telemetry.inductiveSensorStatus
    };
  };
})(window);
