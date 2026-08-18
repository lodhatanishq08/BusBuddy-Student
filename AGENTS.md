# Student PWA Agent Instructions

## Current App

`BusBuddy-Student/` is the Student PWA and static Express host. It is its own Git repository. Preserve unrelated worktree changes.

## Stack

- React `19.2.8`
- Vite `8.2.0`
- JavaScript modules
- Node/Express static host in `server/`
- BusBuddy backend REST auth and profile/preferences API
- BusBuddy backend WebSocket realtime client
- Google Maps JavaScript API via `@googlemaps/js-api-loader`
- PWA manifest and service worker in `public/`

## Commands

From `BusBuddy-Student/`:

```bash
npm install
npm run dev
npm run dev:client
npm run dev:server
npm run build
npm run lint
npm run preview
npm start
```

## Architecture

The PWA signs in through `Backend/` endpoints under `/api/v1`, refreshes through the backend refresh cookie, and receives live bus state through the backend WebSocket at `/ws`.

The local Express server only hosts the built PWA and exposes `/api/health` for the PWA host itself.

## Environment

Required deployment variables:

- `VITE_API_BASE_URL`
- `VITE_WS_URL`
- `VITE_AUTH_PROVIDER=busbuddy`
- `VITE_GOOGLE_MAPS_API_KEY`
- optional `VITE_GOOGLE_MAPS_MAP_ID`

Do not put backend secrets in the PWA environment.
