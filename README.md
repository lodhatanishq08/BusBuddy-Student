# BusBuddy Student PWA

Mobile-first React PWA for students to track their assigned college bus in realtime.

## Stack

- React + Vite frontend
- Node + Express API
- BusBuddy-native backend authentication for student sign-in, with Firebase mode retained during migration
- PostgreSQL-backed BusBuddy backend profile/preferences in native mode
- MongoDB + Mongoose legacy profile/preferences API retained during migration
- Firebase Realtime Database for live driver bus location
- Google Maps JavaScript API for the live tracking map
- Installable PWA manifest and service worker

## Run Locally

```bash
npm install
cp .env.example .env
npm run dev
```

The React app runs at `http://localhost:5173`.

For native BusBuddy auth and WebSocket tracking, run `Backend/` at `http://localhost:3000` and set:

```env
VITE_AUTH_PROVIDER=busbuddy
VITE_API_BASE_URL=http://localhost:3000
VITE_WS_URL=ws://localhost:3000/ws
VITE_REALTIME_SOURCE=websocket
```

The legacy Student Express API still runs at `http://localhost:5050` when Firebase/MongoDB mode is needed.

The student app does not show mock bus data. If MongoDB, Firebase, the driver app, or the network is unavailable, the UI shows a specific error state.

In native mode, the Student PWA signs in through `POST /api/v1/auth/login`, refreshes through the backend HttpOnly refresh cookie, and reads/writes profile preferences through `/api/v1/students/me`. Firebase auth remains available when `VITE_AUTH_PROVIDER=firebase`.

## Bus IDs

Use these display bus numbers in the UI:

- `9`
- `10`
- `11`
- `12`
- `13`

The BusBuddy backend stores canonical IDs such as `bus_9`. The PWA normalizes UI values like `9` to canonical backend IDs when native mode is enabled.

## Firebase Data Shape

Default paths are configurable in `.env`:

- `v2/live/{busId}`
- `v2/buses/{busId}`
- `v2/routes/{routeId}`

For example, bus 9 live location must be written to `v2/live/9`.

Expected location payload:

```json
{
  "lat": 24.5712,
  "lng": 73.6915,
  "speed": 8.4,
  "accuracy": 18.5,
  "heading": 90,
  "status": "en_route",
  "tripId": "trip_9_current",
  "updatedAt": 1786510120000
}
```

Required fields are `lat`, `lng`, `status`, and `updatedAt`. `speed` is treated as meters per second. Use `speedKmh` if the driver app already sends km/h.

Valid `status` values:

- `en_route`
- `paused`
- `completed`
- `offline`

## Google Maps

Enable **Maps JavaScript API** and **Places API** in Google Cloud Console, create a browser API key, then set:

```env
VITE_GOOGLE_MAPS_API_KEY=your-browser-key
VITE_GOOGLE_MAPS_MAP_ID=optional-cloud-map-id
```

Restart `npm run dev` after changing these values.

## Design Language

Shared tokens and design guidance live in `design-language/`. The app consumes the same token set from `src/styles/design-tokens.css`.
