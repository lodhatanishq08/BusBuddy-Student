# BusBuddy Design Language

This directory is the shared visual reference for the student PWA and the driver app.

## Principles

- Mobile first: primary actions must be reachable with one thumb and readable outdoors.
- High contrast: black and yellow remain the core identity, with blue and teal reserved for maps, motion, and secondary status.
- Fast scanning: ETA, bus status, assigned bus, and pickup point are always visible before deeper details.
- Familiar controls: icon buttons for map actions, segmented controls for modes, bottom navigation for primary mobile views.

## Tokens

The source tokens live in `tokens.css` and mirror `src/styles/design-tokens.css`.

## Components

- `top-bar`: student greeting, live/offline status, profile/logout action.
- `glance-panel`: black ETA card with yellow primary action.
- `metric-card`: compact dashboard facts for mobile scanning.
- `live-map`: route visualization and live bus marker.
- `bottom-nav`: three primary sections, fixed to the safe area.
