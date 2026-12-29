# Smart Recycling Station — IoT Monitoring Dashboard

A responsive web-based IoT monitoring dashboard built for **BIW33803 (SDG 11 Target 11.6)** at **UTHM Campus**. The system tracks waste sorting across three compartments using a **WeMos D1 R2 ESP8266** microcontroller, **FC-51 IR** and **M18 Inductive** sensors, **ThingSpeak** cloud telemetry, and **Firebase Authentication + Cloud Firestore** for role-based access, station configuration, and live threshold alert management.

---

## Project Objectives

- Monitor real-time item insertions across three separate compartments: **Bin 1 – Metal**, **Bin 2 – Other Recyclables**, and **Bin 3 – General Waste**.
- Visualize 2-minute firmware counting batches, inductive detection-event counts, historical uploaded-batch performance, and **SDG 11 Target 11.6** campus recyclable diversion metrics (count-based, without misleading weight or fill-percentage estimates).
- Trigger and persist live count-based threshold alerts (**Warning: 6 items**, **Critical: 10 items** per uploaded counting batch (normally every 2 minutes), configurable by Admins).
- Enforce role-based access (`Admin` and `Staff`) with Firebase Authentication and Cloud Firestore Security Rules while keeping an isolated **Offline Sample Telemetry Preview** for demonstrations.

---

## System Features

- **Firebase Authentication & Real-Time Session Monitoring**: Email/password login verified against `users/{uid}` in Firestore (`status == "active"`, `role` in `["admin", "staff"]`), with real-time `onSnapshot` monitoring that immediately ends sessions if an account is disabled or removed.
- **Role-Based Access Control (RBAC)**:
  - **Admin**: Full access to all 6 dashboard views, manages users (`users/{uid}`), configures station parameters, ThingSpeak channel settings, and thresholds (`settings/station`), and manages/deletes alerts.
  - **Staff**: Access to `Overview`, `Bin Monitoring`, `Analytics`, and `Alerts`; reads station settings (`settings/station`), records new live threshold alerts, and acknowledges/resolves alerts (`alerts/{alertId}`) with audit attribution.
- **Dashboard Polling (Every 20 Seconds)**: The dashboard checks ThingSpeak for new entries every 20 seconds. The ESP8266 firmware uploads a counting batch every 120 seconds (`days=30&results=8000`). The current ThingSpeak feed is treated as the source of truth so cleared/reused entry IDs cannot be merged with stale browser cache data.
- **2-Minute Counting Cycle Analytics**: Treats each successful ThingSpeak entry as one uploaded counting batch. The ESP8266 resets counters only after a successful HTTP 200 response; failed uploads retain counts for the next attempt. The dashboard automatically detects a channel clear when the first feed entry ID/timestamp changes, starts a new session, and archives the previous session in Firestore.
- **Session & Daily Reporting**: Overview KPIs aggregate all sessions for the current calendar day. Analytics shows current-session totals, daily collection history, and persistent session history. Session records are shared between Admin/Staff dashboards in Firestore (`stationState/{channelId}` and `stationSessions/{sessionId}`).
- **Offline Sample Telemetry Preview**: Strictly isolated from Firestore and Live ThingSpeak; clears any prior session's ThingSpeak credentials before entering preview mode.

---

## Hardware & ThingSpeak Field Mapping

| ThingSpeak Field | Dashboard Compartment | Sensor / Role |
|---|---|---|
| **Field 1** | `Bin 3 – General Waste` | FC-51 IR #1 (`D2`) item count |
| **Field 2** | `Bin 2 – Other Recyclables` | FC-51 IR #2 (`D3`) item count |
| **Field 3** | `Bin 1 – Metal` | FC-51 IR #3 (`D4`) item count |
| **Field 4** | `M18 Inductive Sensor Detection Count` | Number of inductive detection events in the uploaded counting batch (`D5`) |

---

## Firebase Authentication & Cloud Firestore Architecture

### Firestore Collections

1. **`users/{uid}`**
   - Stores authorized dashboard users (`name`, `email`, `role` [`"admin"` | `"staff"`], `status` [`"active"` | `"inactive"`], `department`, `initials`, `createdAt`, `updatedAt`, `createdBy`).
   - Admins can create accounts (using a secondary Firebase app instance so the Admin remains signed in) and update other users' role/status, but cannot demote, deactivate, or delete themselves.
2. **`settings/station`**
   - Stores shared station metadata (`stationName`, `location`, `sampleIntervalSec`), ThingSpeak configuration (`thingspeak: { channelId, readKey }`), and count thresholds (`thresholds: { warningCount, criticalCount }`).
   - Readable by active Admin and Staff sessions; writable only by Admins (`criticalCount > warningCount >= 1`).
3. **`alerts/{alertId}`**
   - Stores live threshold breach records using deterministic IDs (`cycle-{cycleNumber}-{binId}-{severity}`).
   - Readable and creatable (starting `acknowledged: false, resolved: false`) by active Admin and Staff; Staff updates are restricted to acknowledgement/resolution fields (`acknowledged`, `acknowledgedBy`, `acknowledgedAt`, `resolved`, `resolvedBy`, `resolvedAt`, `updatedAt`); deletion is Admin-only.

### Security & Configuration Setup

- **No credentials committed to GitHub**: Neither Firebase Web App config keys nor ThingSpeak API keys are hardcoded in the repository.
- **Runtime Firebase Web App Config**: On the Sign-In screen, click **Configure Firebase**, paste your Firebase Web App config object/JSON, and click **Save Firebase Config** (saved only in your browser's `localStorage` under `srs_firebase_app_config`).
- **Firestore Security Rules (`firestore.rules`)**:
  - The repository includes [firestore.rules](firestore.rules) matching the collection paths and RBAC checks used by `js/firebase.js`, including `stationState` and `stationSessions` for persistent session tracking.
  - **Important:** Before production use, open **Firebase Console → Firestore Database → Rules**, verify the published rules match `firestore.rules`, and publish them manually. Also ensure self-service sign-ups are restricted or monitored in **Firebase Console → Authentication → Settings**.
- **Security Note on Static Hosting**: Because this Firebase Hosting static site polls ThingSpeak directly from the browser, authenticated Staff sessions must read `settings/station` (including `thingspeak.readKey`). For stricter isolation of private ThingSpeak keys, route ThingSpeak reads through a backend proxy / Cloud Function.

---

## Project Structure

```text
Smart-Recycling-Station/
├── index.html          # Auth gate, responsive app shell, sidebar & Firebase v10 compat SDK tags
├── css/
│   └── styles.css      # Green, white & light-grey design tokens and responsive layout rules
├── js/
│   ├── data.js         # State management, SDG 11.6 & count metrics, sample telemetry isolation
│   ├── firebase.js     # Firebase Auth, Firestore CRUD, listeners & persistent session tracking
│   ├── thingspeak.js   # ThingSpeak Channel Read API client, daily aggregation & 2-min cycle analysis
│   ├── charts.js       # Dependency-free responsive SVG charts with ResizeObserver & tooltips
│   ├── views.js        # HTML template renderers and RBAC views for all 6 sections
│   └── app.js          # Auth flow, role guards, 20s dashboard polling, live alert generation & UI handlers
├── firestore.rules     # Reference Cloud Firestore Security Rules for Admin/Staff RBAC
├── firebase.json       # Firebase Hosting config (public root & strict ignore exclusions)
├── .firebaserc         # Firebase project alias (smart-recycling-station-iot)
├── .gitattributes      # Git line-ending configuration
├── .gitignore          # Excludes secrets, .env, .firebase/, firmware headers & editor files
└── README.md           # Project setup, architecture, and deployment documentation
```

---

## Running Locally

Because this project uses vanilla HTML, CSS, and JavaScript with no build step:

```bash
cd Smart-Recycling-Station
python -m http.server 8080 --bind 127.0.0.1
```

Then open [http://127.0.0.1:8080](http://127.0.0.1:8080) in your browser:
1. Click **Configure Firebase**, paste your Firebase Web App config, and sign in with an **Admin** or **Staff** account—or click **Preview Offline Sample Telemetry (No Login)** for an isolated offline demo.
2. When signed in as Admin, open **Settings** to configure ThingSpeak and item count thresholds (`settings/station`), and **User Management** to manage `Admin` and `Staff` accounts.

---

## Deploying to Firebase Hosting

This project is deployed using **Firebase Hosting** (Firebase project ID: `smart-recycling-station-iot`), **not** GitHub Pages.

- **Live Dashboard URL:** [https://smart-recycling-station-iot.web.app](https://smart-recycling-station-iot.web.app)
- **Team Access:** Group members and campus staff can open the live URL directly in any browser without downloading the project and sign in using their assigned **Admin** or **Staff** accounts (managed by an Admin under **User Management**). On Firebase Hosting, the dashboard auto-initializes Firebase via `/__/firebase/init.json` while keeping manual Firebase configuration for local development.
- **Public File Hygiene:** [firebase.json](firebase.json) configures `"public": "."` with a strict `"ignore"` list so `firestore.rules`, `README.md`, `.git`, `.gitignore`, `.firebaserc`, `firebase.json`, `node_modules`, and local config files are excluded from public Hosting deployment.

### Deployment Commands

Run the following commands from the `Smart-Recycling-Station` folder (using `firebase.cmd` on Windows when PowerShell script execution blocks `.ps1` wrappers):

```cmd
firebase.cmd login
firebase.cmd use smart-recycling-station-iot
firebase.cmd deploy --only hosting
```

After deploying:
1. Verify in **Firebase Console → Authentication → Settings → Authorized domains** that `smart-recycling-station-iot.web.app` (and `smart-recycling-station-iot.firebaseapp.com`) is authorized.
2. Deploy the updated rules with `firebase.cmd deploy --only firestore:rules` (or publish the contents of [firestore.rules](firestore.rules) in Firebase Console → Firestore Database → Rules). This is required for `stationState` and `stationSessions` access.
3. Verify in **Firebase Console → Firestore Database → Rules** that your published rules match [firestore.rules](firestore.rules).
