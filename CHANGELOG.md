# Changelog

## Unreleased

### Fixed

- Imported models (OBJ / FBX) now reload when the file has changed on disk. Re-importing, dropping,
  or using Replace… / Relink… on a model that was re-exported to the same path used to show the copy
  already in memory until the app was restarted. Every object linked to that file updates together.
  - `AssetHandle` carries the file's `modified` time; the store keeps it per path (`modified`,
    set through `markFound`), and `assetUrl(path, version)` adds it to the model's load URL so the
    loader cache misses when the file changes. The superseded cache entry is cleared.
  - Files touched: `src/main.ts`, `src/shared/types.ts`, `src/renderer/store.ts`,
    `src/renderer/actions.ts`, `src/renderer/viewer/SceneObjects.tsx`.
