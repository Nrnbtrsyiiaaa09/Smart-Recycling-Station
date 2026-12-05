# Smart Recycling Station — IoT Monitoring Dashboard

A responsive web-based IoT monitoring dashboard built for a university **Smart Recycling Station** project. The system tracks waste sorting across three separate compartments using a **WeMos D1 R2 ESP8266** microcontroller, infrared and inductive sensors, and **ThingSpeak** cloud telemetry, with a built-in **Sample Telemetry** fallback mode for offline demos.

---

## Project Objectives

- Monitor real-time waste collection across three separate bins: **Metal**, **Other Recyclables**, and **General Waste**.
- Visualize 2-minute hardware counting cycles, inductive metal detection events, and historical cycle-by-cycle performance.
- Provide an intuitive, responsive green-and-white web dashboard suitable for campus demonstrations, supervision, and future backend/database expansion.
- Maintain clean separation between frontend UI code and private ThingSpeak/hardware credentials.

---

## System Features

- **Live ThingSpeak Polling (Every 20 Seconds)**: Automatically retrieves Fields 1–4 from the ThingSpeak Channel Read API with overlap protection (`isRequestInFlight`) and clear status indicators (`Connected`, `Updating`, `Connection Error`, `Sample Telemetry`).
- **2-Minute Counting Cycle Detection**: Detects counter resets between 2-minute firmware cycles, displays the live **Current 2-Minute Cycle** progress bar (`uploads / 6`), and archives completed cycle totals before reset.
- **2-Minute Cycle Analytics & Comparisons**: View completed cycle history with `7 Cycles` and `30 Cycles` filters, cycle-by-cycle bar comparisons, waste composition donut chart, and peak disposal hours.
- **Outage Retention & Sample Telemetry Fallback**: If ThingSpeak is temporarily unreachable during a live session, the dashboard retains the last successfully retrieved readings and retries automatically every 20 seconds; offline or unconfigured sessions fall back cleanly to Sample Telemetry.
- **Responsive Layout**: Fixed left sidebar on desktop and collapsible slide-out navigation drawer on tablet and mobile devices.
- **Zero-Build Architecture**: Runs directly in any modern browser using pure HTML, CSS, and modular JavaScript with dependency-free SVG charts.

---

## Hardware Components

| Component | Qty | Role in System |
|---|---|---|
| **WeMos D1 R2 (ESP8266)** | 1 | Main Wi-Fi microcontroller reading sensors, managing 2-minute counting cycles, and uploading telemetry to ThingSpeak every 20 seconds |
| **FC-51 IR Sensor** | 3 | Object/entry detection across the three waste bins (`D1 / GPIO5`, `D2 / GPIO4`, `D6 / GPIO12`) |
| **M18 Inductive Proximity Sensor** | 1 | Metallic vs. non-metallic object classification on Bin 1 (`D5 / GPIO14`) |

---

## Software & Technologies Used

- **Frontend**: HTML5, CSS3 (Custom Properties, CSS Grid, Flexbox), Vanilla ES6 JavaScript
- **Data Visualization**: Custom responsive SVG grouped bar, donut, and hourly bar charts (`js/charts.js`) with interactive hover tooltips
- **IoT Cloud Platform**: [ThingSpeak](https://thingspeak.com/) Channel Read API (`feeds.json`)
- **Client Storage**: Browser `localStorage` for storing ThingSpeak Channel ID and Read API Key locally without hardcoding secrets in source code

---

## ThingSpeak Integration

The dashboard retrieves **Fields 1–4** from ThingSpeak (`days=30&results=8000` with `entry_id` deduplication):

| ThingSpeak Field | Dashboard Name | Description |
|---|---|---|
| **Field 1** | `Bin 1 – Metal` | Cumulative metal item count within the current 2-minute cycle |
| **Field 2** | `Bin 2 – Other Recyclables` | Cumulative non-metal recyclables count within the current 2-minute cycle |
| **Field 3** | `Bin 3 – General Waste` | Cumulative general waste count within the current 2-minute cycle |
| **Field 4** | `M18 Inductive Sensor` | Inductive detection status (`1` = `Metal Detected`, `0` = `Standby (No Metal)`) |

### Calculated Metrics

- **Total Items Collected** (current cycle): `Bin 1 + Bin 2 + Bin 3`
- **Recycling Rate**: `(Bin 1 + Bin 2) / Total Items × 100` (displays `0%` when `Total Items` is `0`)
- **Completed Cycles**: Whenever any bin counter drops below the previous ThingSpeak reading, a cycle reset is detected and the previous cycle's final cumulative counts are saved into historical cycle analytics.

### Configuring Channel ID & Read API Key Safely

- **No API keys or Channel IDs are hardcoded in the repository.**
- Open **Settings** in the dashboard sidebar and enter your **Channel ID** and **Read API Key** (leave the Read API Key blank if your ThingSpeak channel is public).
- Settings are saved only in your browser's `localStorage` (`srs_thingspeak_config`).
- **Security Tip for Collaborators**: Never commit your ThingSpeak **Write API Key**, Wi-Fi SSID, or Wi-Fi password when adding ESP8266 firmware files—keep them in an untracked `secrets.h` file (already ignored by `.gitignore`). For production deployments with private ThingSpeak channels, route Read API requests through a backend proxy with environment variables (`.env`).

---

## Dashboard Modules

1. **Overview** — 5 KPI cards (`Total Items Collected`, `Bin 1 – Metal`, `Bin 2 – Other Recyclables`, `Bin 3 – General Waste`, `Recycling Rate`), **2-Minute Cycle Analytics** chart (`7 Cycles` / `30 Cycles`), **Recent Activity** feed, **Current 2-Minute Cycle** progress card, and **IoT Node & Cloud Summary**.
2. **Bin Monitoring** — Individual compartment cards for all three bins, controller/sensor GPIO diagnostics table, and presentation demo simulator controls (for Sample mode).
3. **Analytics** — Completed cycle metrics, **Cycle-by-Cycle Comparison** chart, **Waste Composition Share** donut chart, **Peak Disposal Hours** chart, **Completed Cycles History** table, and CSV export.
4. **Alerts** — Filterable notifications feed (`All`, `Critical`, `Warning`, `Info`, `Resolved`) with `Acknowledge` and `Mark Resolved` actions.
5. **User Management** — Searchable and role-filterable team/operator directory preview (authentication is not implemented in this frontend prototype).
6. **Settings** — Station profile, ThingSpeak Channel ID & Read API Key configuration, `Save & Fetch ThingSpeak` / `Use Sample Telemetry` mode switch, and alert fill thresholds.

---

## Project Structure

```text
Smart-Recycling-Station/
├── index.html          # App shell, left sidebar navigation, topbar, modal & toast containers
├── css/
│   └── styles.css      # Green, white & light-grey design tokens and responsive layout rules
├── js/
│   ├── data.js         # State management, Sample Telemetry fallback, and live data application
│   ├── thingspeak.js   # ThingSpeak Channel Read API client, deduplication & 2-min cycle analysis
│   ├── charts.js       # Dependency-free SVG chart renderers and hover tooltips
│   ├── views.js        # HTML template renderers for all 6 dashboard sections
│   └── app.js          # Hash routing, 20-second polling controller, and UI event handlers
├── .gitattributes      # Git line-ending configuration
├── .gitignore          # Excludes secrets, .env, firmware secret headers, OS & editor files
└── README.md           # Project documentation
```

---

## Running the Dashboard Locally

Because this project uses vanilla HTML, CSS, and JavaScript with no build tools required, you can run it locally in seconds:

### Option 1: Python Built-in HTTP Server (Recommended)

```bash
cd Smart-Recycling-Station
python -m http.server 8080 --bind 127.0.0.1
```

Then open [http://127.0.0.1:8080](http://127.0.0.1:8080) in your browser.

### Option 2: VS Code Live Server

1. Open the `Smart-Recycling-Station` folder in VS Code.
2. Right-click `index.html` and choose **Open with Live Server**.

### Option 3: Direct File Open

You can also double-click `index.html` directly in your file explorer (`file://`)—the dashboard avoids ES module CORS restrictions and runs in **Sample Telemetry** mode immediately. (To fetch live ThingSpeak data, serving via `http://127.0.0.1:8080` is recommended.)

---

## Deploying to GitHub Pages

1. Commit and push your local changes (including `index.html`, `css/`, `js/`, `.nojekyll`, and `README.md`) to your GitHub repository.
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select your main branch (e.g. `main`) and folder **`/ (root)`**, then click **Save**.
4. Once published, open the live URL (`https://<your-username>.github.io/Smart-Recycling-Station/`).
5. Because API keys are not hardcoded in the repository, each visitor initially sees **Sample Telemetry** mode. To view live hardware readings online, open **Settings** in the dashboard sidebar and enter your **Channel ID** (and **Read API Key** if the channel is private), then click **Save & Fetch ThingSpeak**.

> **Note on Private Repositories:** Standard **GitHub Free** accounts only support GitHub Pages on **public** repositories. Publishing GitHub Pages from a **private** repository requires **GitHub Pro** (included free for students via the **GitHub Student Developer Pack**), **GitHub Team**, or **GitHub Enterprise**.
