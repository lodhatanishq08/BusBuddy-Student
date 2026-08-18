# Student PWA Agent Instructions

## Current app

`BusBuddy-Student/` is the Student PWA. The original planning docs may call it `student-pwa/`, but the actual folder in this workspace is `BusBuddy-Student/`. Do not rename it unless the user explicitly requests a restructuring task.

This folder is its own Git repository. Preserve unrelated worktree changes.

## Stack

- React `19.2.8`
- Vite `8.2.0`
- JavaScript modules, not TypeScript
- Node/Express API in `server/`
- Firebase Web SDK for Authentication and Realtime Database
- BusBuddy backend REST/WebSocket migration client
- MongoDB + Mongoose for student profile/preferences
- Google Maps JavaScript API via `@googlemaps/js-api-loader`
- PWA manifest and service worker in `public/`

Package manager evidence: `package-lock.json` is present, so use npm commands.

## Commands

From `BusBuddy-Student/`:

```bash
npm run dev
npm run dev:client
npm run dev:server
npm run build
npm run lint
npm run preview
npm start
npm run seed:live-users
```

`npm run dev` starts the Vite client and Express server together. Vite proxies `/api` to `http://localhost:5050`.

## PWA architecture

- App entry: `src/main.jsx`
- Main UI: `src/App.jsx`
- Error boundary: `src/components/AppErrorBoundary.jsx`
- Manifest: `public/manifest.webmanifest`
- Service worker: `public/sw.js`

The service worker is registered only in production builds. In development, existing service worker registrations are unregistered.

Service worker cache name is currently `busbuddy-student-v5`. It caches the app shell and runtime GET assets, excluding `/api` requests.

## Authentication

The primary client auth path uses Firebase Authentication:

- `signInStudentWithFirebase()`
- `registerStudentWithFirebase()`
- `onStudentAuthStateChanged()`
- `getCurrentFirebaseIdToken()`

The browser sends Firebase ID tokens as Bearer tokens to the Express API. The Express API verifies Firebase ID tokens manually using Google's Firebase public certs, then creates/updates MongoDB user/student records.

Legacy local JWT endpoints still exist in the server:

- `POST /api/auth/register`
- `POST /api/auth/login`

The current React app uses `POST /api/auth/firebase` through `src/services/api.js`.

## Current REST API

Current API base: `/api`.

Implemented endpoints:

- `GET /api/health`
- `POST /api/auth/firebase`
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/students/me`
- `PATCH /api/students/me/preferences`

Do not assume these are final production APIs.

## MongoDB models

MongoDB is connected through `MONGO_URI` and optional `MONGO_DB_NAME`.

Current Mongoose models:

- `User`
- `Student`

Current Student fields include:

- `userId`
- `name`
- `email`
- `studentCode`
- `busId`
- `routeId`
- `pinnedStopId`
- `stopAlias`
- `customPin.lat`
- `customPin.lng`

Current allowed student bus IDs are the strings `9`, `10`, `11`, `12`, and `13`.

## Firebase Realtime Database listener

Live bus tracking is implemented in:

- `src/services/busbuddyRealtime.js`
- `src/services/firebase.js`
- `src/hooks/useBusTracker.js`
- `src/utils/eta.js`

Phase 6 added the BusBuddy backend WebSocket as the default realtime source. `useBusTracker()` keeps the existing UI-facing shape stable while selecting a source with `VITE_REALTIME_SOURCE`:

- `websocket`: BusBuddy backend WebSocket primary
- `firebase`: legacy Firebase listener only
- `comparison`: BusBuddy backend primary, Firebase fallback/comparison

The backend WebSocket client sends Firebase ID tokens in `client_hello` and hydrates initial state from `VITE_API_BASE_URL`.

`subscribeToBus()` remains as the Firebase fallback and listens to multiple compatible paths:

- `liveLocations/{busKey}` where `busKey` is `bus_{busId}`
- `liveLocations/{busId}`
- configurable `VITE_FIREBASE_LOCATION_PATH_TEMPLATE`, defaulting to `v2/live/{busId}`
- `v2/live/{busId}`
- `buses/{busId}/location`
- `live/{busId}`

It also listens for bus metadata at:

- configurable `VITE_FIREBASE_BUS_PATH_TEMPLATE`, defaulting to `v2/buses/{busId}`
- `buses/{busKey}`
- `buses/{busId}`
- `activeTrips/{busKey}`
- `activeTrips/{busId}`

Route metadata is read from configurable `VITE_FIREBASE_ROUTE_PATH_TEMPLATE`, defaulting to `v2/routes/{routeId}`.

## Live bus normalization

The PWA normalizes location records with either short or Android-style field names:

- `lat` or `latitude`
- `lng` or `longitude`
- `speedKmh`, `speedMetersPerSecond`, or `speed`
- `updatedAt`, `uploadedAt`, `capturedAt`, `lastHeartbeatAt`, or `timestamp`
- backend timestamps such as `recordedAt` and `receivedAt`
- status values including `LIVE`, `STALE`, `ACTIVE`, `EN_ROUTE`, `PAUSED`, `COMPLETED`, and `OFFLINE`

Live data is stale after 2 minutes.

## Map and ETA

Live map:

- Uses Google Maps JavaScript API.
- Renders custom overlay bus and stop markers.
- Uses Google DirectionsService for route display from bus to marked stop/fallback destination.
- Refreshes route request every 30 seconds or after bus movement of at least 120 meters.

ETA:

- `calculateEtaMinutes()` uses haversine distance to the student's `customPin`.
- Speed defaults to at least 20 km/h and never below 8 km/h.
- Formula adds a 15% buffer plus 3 minutes.

## Environment configuration

Document environment variable names only. Do not expose values.

Known variables:

- `PORT`
- `CLIENT_ORIGIN`
- `MONGO_URI`
- `MONGO_DB_NAME`
- `MONGO_CONNECT_TIMEOUT_MS`
- `JWT_SECRET`
- `JWT_EXPIRES_IN`
- `FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_API_BASE_URL`
- `VITE_WS_URL`
- `VITE_REALTIME_SOURCE`
- `VITE_FIREBASE_LOCATION_PATH_TEMPLATE`
- `VITE_FIREBASE_BUS_PATH_TEMPLATE`
- `VITE_FIREBASE_ROUTE_PATH_TEMPLATE`
- `VITE_GOOGLE_MAPS_API_KEY`
- `VITE_GOOGLE_MAPS_MAP_ID`
- `VITE_COLLEGE_DESTINATION_NAME`
- `VITE_COLLEGE_DESTINATION_LAT`
- `VITE_COLLEGE_DESTINATION_LNG`

The source currently contains Firebase fallback constants. Do not copy those values into docs or chat; prefer moving toward environment-only configuration in future security work.
