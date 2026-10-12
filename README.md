# BusBuddy Student PWA

Mobile-first React PWA for students to track their assigned college bus in realtime.

## Student Accounts

Students choose **Create account** on the Student sign-in screen and register with a unique username, password and password confirmation. No email or Admin-created profile is required. Sign in uses username/password; existing email-only accounts can enter their email in the same field. Admin login still uses email and password.

Deploy the matching Backend and apply migration `008_student_usernames` before this PWA. Super Admin Users now manages self-registered students rather than creating them or uploading email whitelists. Public username signup does not verify college membership. Forgotten passwords use the existing Super Admin reset process. Real credentials require HTTPS.

## Stack

- React + Vite frontend
- Node + Express static PWA host
- BusBuddy-native backend authentication for student sign-in
- PostgreSQL-backed BusBuddy backend profile/preferences
- Backend WebSocket live driver bus location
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
```

The Student Express server only hosts the built PWA. API requests go to the `Backend/` service.

The student app does not show mock bus data. If the backend, driver app, or network is unavailable, the UI shows a specific error state.

The Student PWA signs in through `POST /api/v1/auth/login`, refreshes through the backend HttpOnly refresh cookie, and reads/writes profile preferences through `/api/v1/students/me`.

## Bus IDs

Use these display bus numbers in the UI:

- `9`
- `10`
- `11`
- `12`
- `13`

The BusBuddy backend stores canonical IDs such as `bus_9`. The PWA normalizes UI values like `9` to canonical backend IDs when native mode is enabled.

## Google Maps

Enable **Maps JavaScript API** and **Places API** in Google Cloud Console, create a browser API key, then set:

```env
VITE_GOOGLE_MAPS_API_KEY=your-browser-key
VITE_GOOGLE_MAPS_MAP_ID=optional-cloud-map-id
```

Restart `npm run dev` after changing these values.

## Design Language

Shared tokens and design guidance live in `design-language/`. The app consumes the same token set from `src/styles/design-tokens.css`.
