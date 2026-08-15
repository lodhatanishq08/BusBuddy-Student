# BusBuddy Student PWA

Mobile-first React PWA for students to track their assigned college bus in realtime.

## Stack

- React + Vite frontend
- Node + Express API
- Firebase Authentication for student sign-in
- MongoDB + Mongoose for student profiles, primary bus, and marked-location preferences
- Firebase Realtime Database for live driver bus location
- Google Maps JavaScript API for the live tracking map
- Installable PWA manifest and service worker

## Run Locally

```bash
npm install
cp .env.example .env
npm run dev
```

The React app runs at `http://localhost:5173` and the API runs at `http://localhost:5050`.

The student app does not show mock bus data. If MongoDB, Firebase, the driver app, or the network is unavailable, the UI shows a specific error state.

Authentication is shared with the driver-side Firebase project. The Express API verifies Firebase ID tokens and then reads/writes the student's MongoDB profile.

## Bus IDs

Use these exact bus IDs in MongoDB and Firebase:

- `9`
- `10`
- `11`
- `12`
- `13`

Student accounts are not tied to one bus for viewing. After login, every student can switch between all five buses. `student.busId` stores only the user's saved primary/default bus.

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
