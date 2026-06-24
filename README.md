# STAC SAR Explorer v4.0

A GitHub Pages friendly, provider-agnostic STAC explorer for SAR and imagery catalogs.

This branch replaces the single-file Umbra SAR Navigator prototype with a modular browser application. It is still static HTML/CSS/JavaScript, so it can be hosted directly on GitHub Pages without a build system, but the code is split into maintainable modules.

## Goals

- Load public STAC Catalog, Collection, Item, FeatureCollection, and simple STAC API roots.
- Keep Umbra-specific GEC COG path recovery isolated in a provider adapter.
- Let ICEYE, Maxar, Earth Search, and custom catalogs run through a generic STAC asset pipeline.
- Stream Cloud Optimized GeoTIFFs when a provider exposes a browser-readable `.tif` or `.tiff` asset.
- Fall back to preview overlays when full-resolution imagery is not exposed or browser-CORS compatible.
- Keep the app deployable as open-source static files on GitHub Pages.

## File structure

```text
index.html                    Shell layout and CDN dependencies
styles.css                    Application styling
src/app.js                    Main app coordinator
src/config/catalogs.js        Catalog presets and provider capabilities
src/core/http.js              Fetch, timeouts, progress helpers
src/core/stac.js              STAC traversal/crawl logic
src/core/url.js               URL normalization and asset classification
src/core/cog.js               GeoTIFF magic-byte validation and COG loading
src/providers/generic.js      Generic STAC asset adapter
src/providers/umbra.js        Umbra-specific GEC/SIDD/SICD/CPHD URL resolver
src/providers/iceye.js        ICEYE provider styling/metadata adapter
src/ui/map.js                 Leaflet maps, panes, layer groups, COG rendering
src/ui/toast.js               Notifications and icon refresh helper
legacy/                       Prior v1.3.8 single-file app checkpoint
```

## Running locally

Because browser CORS and binary streaming usually fail from `file://`, run a local web server:

```bash
python3 -m http.server 8080
```

Then open:

```text
http://localhost:8080/
```

## Deploying to GitHub Pages

1. Commit the contents of this folder to a GitHub repository.
2. In repository settings, enable GitHub Pages from the `main` branch root or `/docs` if you move the files there.
3. Open the generated Pages URL.

No bundler is required.

## Provider strategy

The application loads every catalog through a provider adapter:

- `generic`: trusts STAC asset URLs and classifies assets by real file extension first.
- `iceye`: generic STAC mode with ICEYE styling; COGs are streamed only when exposed by STAC assets.
- `umbra`: generic STAC assets plus provider-derived delivery rows for `_GEC.tif`, `_SIDD.nitf`, `_SICD.nitf`, `_CPHD.cphd`, and `_METADATA.json` when the STAC item exposes enough target, UUID, and collect-folder context.

To add another provider, add a preset in `src/config/catalogs.js` and optionally add a new adapter under `src/providers/`.

## Notes

v4.0 is an architectural branch. It intentionally moves away from Umbra-only UI language and isolates Umbra-specific COG recovery as one provider implementation.
