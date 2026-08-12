# BusBuddy Student PWA

Mobile-first React PWA for students to track their assigned college bus in realtime.

## Stack

- React + Vite frontend
- Node + Express API
- MongoDB + Mongoose for student auth and preferences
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

If `MONGO_URI` or Firebase credentials are not configured, the app still runs with an in-memory auth store and animated demo bus data.

## Firebase Data Shape

Default paths are configurable in `.env`:

- `buses/{busId}/location`
- `buses/{busId}`
- `routes/{routeId}`

Expected location payload:

```json
{
  "latitude": 24.5712,
  "longitude": 73.6915,
  "speed": 8.4,
  "timestamp": 1786510120000
}
```

`speed` is treated as meters per second. Use `speedKmh` if the driver app already sends km/h.

## Google Maps

Enable **Maps JavaScript API** and **Places API** in Google Cloud Console, create a browser API key, then set:

```env
VITE_GOOGLE_MAPS_API_KEY=your-browser-key
VITE_GOOGLE_MAPS_MAP_ID=optional-cloud-map-id
```

Restart `npm run dev` after changing these values. Without a key, the tracking screen uses the built-in fallback route map.

## Design Language

Shared tokens and design guidance live in `design-language/`. The app consumes the same token set from `src/styles/design-tokens.css`.
