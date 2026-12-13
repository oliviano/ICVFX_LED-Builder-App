# O2D ICVFX LED Builder (Desktop)

Parametric LED-wall planner for virtual production. Electron + React + React Three Fiber.
See [docs/SPEC.md](docs/SPEC.md) for the full specification.

## Develop

Requires Node.js 22 or newer.

    npm install
    npm start          # run the app with hot reload
    npm test           # unit tests (geometry, camera maths, project files)
    npm run typecheck
    npm run lint

## Build installers

    npm run make       # output in out/make

- **macOS**: produces a `.dmg` and a `.zip`.
- **Windows**: run the same command on a Windows machine (after `git pull` + `npm install`)
  to produce `LED-Builder-Setup.exe` and a portable `.zip`.
  `npm run package` gives an unpacked folder in `out/` instead.

Builds are currently unsigned. macOS will warn on first open (right-click → Open);
Windows SmartScreen will warn until the installer is code-signed.

## Layout

    src/main.ts        main process: window, menu, dialogs, media:// protocol, AI request
    src/preload.ts     the `window.api` bridge
    src/shared/        types shared by all three processes
    src/renderer/      React UI
      store.ts         app state (Zustand) and project file read/write
      actions.ts       new / open / save / export
      lib/             wall geometry, OBJ writer, camera maths (pure, unit-tested)
      viewer/          3D scene
      components/      sidebar panels (shadcn/ui in components/ui)
      data/            tile and camera catalogues, defaults, factory presets
