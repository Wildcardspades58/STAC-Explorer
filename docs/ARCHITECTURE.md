# v4.0 Architecture

## Design principles

1. **STAC first**: the app treats Catalogs, Collections, Items, FeatureCollections, and STAC API roots as first-class inputs.
2. **Provider adapters**: provider quirks are isolated from the core UI. The core app never assumes Umbra naming unless the Umbra adapter is active.
3. **Progressive deliverables**: assets from STAC are shown immediately. Provider-derived assets are added when deterministic enough. Network validation happens on click, not during UI selection.
4. **COG safety**: COG rendering performs byte-signature validation before parsing; HTML/XML/JSON/NITF payloads are rejected with clear errors.
5. **GitHub Pages friendly**: no build process, no server-side code, and no private API keys.

## Module flow

```text
app.js
  -> config/catalogs.js
  -> core/stac.js
      -> core/http.js
      -> core/url.js
  -> providers/index.js
      -> providers/generic.js
      -> providers/umbra.js
      -> providers/iceye.js
  -> ui/map.js
      -> core/cog.js when streaming
```

## Catalog support levels

| Catalog type | v4.0 support |
| --- | --- |
| Static STAC Catalog | Browse children/items, scan recursively |
| Static STAC Collection | Browse item links when exposed, scan recursively |
| STAC Item | Add footprint/details/assets directly |
| STAC FeatureCollection | Add all features directly |
| STAC API Root | Inspect root/collection links; full search UI planned for v4.1 |

## Next architecture targets

- v4.1: STAC API `/search` UI with bbox/date/cloud cover/provider filters.
- v4.2: Web Worker based COG parsing fallback and tiled rendering modes.
- v4.3: Persistent workspace state in IndexedDB/localStorage.
- v4.4: Plugin-style provider manifest loaded from JSON.
