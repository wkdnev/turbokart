# Turbo Kart GP Course Format 1.0

This folder is the data-only boundary between the standalone Course Designer and Turbo Kart GP.

- `course-core.js` provides deterministic document defaults, validation, safe parsing and conversion to the current game runtime definition.
- `course-v1.schema.json` documents the package envelope and primary limits.
- A `.tkcourse` file is UTF-8 JSON in version 1. ZIP packaging can be introduced in a later format version without allowing executable content.
- Course packages may contain embedded PNG/WebP data URLs for local custom scenery. A public submission service must decode, scan, re-encode and externally store those assets before publication.
- The editor and game must both validate a package. Transport or prior validation never makes a package trusted.

Version 1 intentionally has one canonical closed racing line. Added road polygons and off-road islands can form plazas and roundabouts, but do not define independently scored alternate routes.
