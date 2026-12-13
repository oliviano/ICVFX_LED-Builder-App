# O2D ICVFX LED Builder — Desktop Spec

Status: v1.2 · 2026-12-14 (sections 3-6 describe v1.0; section 8 lists what v1.1 changed; **section 9 lists what v1.2 changed and takes precedence**)
Source of truth for behaviour: the web build in `Dev_PreviousBuild/ICVFX_LED-Builder-main` (devlog v0.3.5).

## 1. Purpose

A parametric LED-wall planning tool for virtual production (ICVFX). The user describes a wall
(tile type, columns × rows, curvature), previews it in 3D with content mapped onto it, checks
framing through a physically accurate cine camera, and exports the wall mesh (OBJ with UVs) for
use in Unreal / Disguise / TouchDesigner / DCC tools.

The desktop app replaces the Google AI Studio–hosted web app with an offline-capable macOS and
Windows application that works with real files on disk.

## 2. What the current web app does (audit)

### 2.1 Architecture
- React 19 + Vite SPA, Three.js via React Three Fiber + drei, Tailwind from CDN, lucide icons.
- Express server exists only to proxy one Gemini call (`POST /api/gemini/generate`) and serve the SPA.
- All state is a single `WallConfig` object in `App.tsx`, prop-drilled; presets in `localStorage`.

### 2.2 Features
| Area | Behaviour |
|---|---|
| **Array layout** | Columns 1–100 (slider 1–50), rows 1–50 (slider 1–20). |
| **Tile specs** | Preset dropdown (ROE BP2V2 176px, Black Onyx 176px, Obsidian 192px, Custom). Width/height (mm), resolution X/Y (px). Editing any value manually flips the preset to Custom. |
| **Curvature** | *Uniform*: one angle per joint, slider −15…15° (step 0.5), numeric entry unbounded. *Joints*: per-joint angle table; switching to Joints seeds every joint with the uniform angle. Positive = concave (wraps toward the viewer at +Z). |
| **Joint gizmos** | In Joints mode (not in Cine Mode), each joint shows a clickable bar in the viewport. Selecting one highlights it, shows a floating angle input above the wall, and scrolls the table row into view. Clicking empty space deselects. |
| **Wall geometry** | One quad per tile, columns hinged at shared vertical edges, wall re-centred so the middle column (odd) or middle joint (even) sits at the origin facing +Z, base at Y=0. UVs span 0–1 across the whole wall. |
| **Stats panel** | Total resolution, dimensions (m), pixel pitch (mm), megapixels, tile count. Hidden in Cine Mode. |
| **Media** | Load one image or video (mp4/webm) onto the wall as an emissive texture. Mapping: *Stretch* or *Fit-Best* (cover, centre-cropped using flat wall aspect). Video is muted and looped. |
| **Cine Mode** | Switches the viewport from orbit camera to a locked "tripod" camera. Camera body + sensor-mode presets (ARRI Alexa 35 / Mini LF, Sony Venice 2, RED V-Raptor, Blackmagic URSA 12K / Cine 12K, generic S35 / FF, Custom). Focal length 12–300mm slider, quick buttons 18/35/50/85, manual entry. Tripod X/Y/Z (m), pan/tilt (°). "Look At Screen" aims at wall centre. Right-drag in viewport pans/tilts (0.2°/px, tilt clamped ±90°). |
| **Cine overlay** | Red frame-line matte matching the sensor aspect, 30% dim outside, corner ticks, crosshair, HUD: camera + mode, focal length, H/V FOV, aspect, distance to screen. Vertical FOV = 2·atan(sensorH / 2f); if the viewport is narrower than the sensor aspect the camera widens so full sensor width stays visible. |
| **Stand-in** | Toggle a human-scale "Puck" OBJ model; X (−10…10m), Z (−5…15m), rotation 0–360°; Reset and Origin buttons. Capsule placeholder if the model fails to load. |
| **Presets** | Save current config by name, apply, delete, export/import as JSON, restore 3 factory templates. Stored in `localStorage`. |
| **AI assistant** | Free-text prompt → Gemini returns columns, rows, tile size, curve angle → applied to config. |
| **OBJ export** | `led-wall-{cols}x{rows}.obj`, quads, per-tile UVs and normals, metres. |

### 2.3 Defects found in the web build (fixed in the rebuild)
1. Factory presets reference camera/sensor IDs that do not exist (`arri_alexa_35`, `8k_17_9`, `8k_3_2`) and a 256px resolution labelled as BP2V2 (which is 176px). Applying them leaves dropdowns in an invalid state.
2. RED sensor mode with id `4k_16x9` is labelled "8K 2:1" with 19.2×10.8mm dimensions — mislabelled data.
3. The logo (`/data/O2D_LOGO_A_WoBnT_256px.png`) is not in the repo; `Puck.obj` is not copied by the production build, so production always shows the placeholder.
4. `index.css` is referenced but missing; Tailwind and all libraries load from CDNs; the drei `Environment preset="city"` HDR downloads from a CDN at runtime. None of this works offline.
5. Media is a `blob:` URL stored inside config — saved presets carry dead URLs.
6. Typing in a number field and clearing it writes `NaN` into state (camera position, focal length), which can break the camera.
7. "Distance to Screen" measures to the wall's origin, fine for flat walls only (kept as-is, labelled as centre distance).
8. "Look At Screen" tilts the wrong way (up when the wall centre is below the camera); invisible at the default height, wrong elsewhere.
9. Joint gizmos use an XYZ Euler decomposition, so bars rotate incorrectly once a wall's accumulated curve passes 90°.
10. Curve-angle array is resized in two places (effect in `Controls` and handler in `App`), causing an extra render.

## 3. Desktop app — v1.0 scope

### 3.1 Parity
Everything in §2.2, with the same maths (geometry, FOV, cover mapping) ported unchanged and the §2.3 defects fixed.
One deliberate visual change: wall content is drawn unlit and without tone mapping, so colours match the source file.

### 3.2 New for desktop
- **Project files**: New / Open / Save / Save As of `.icvfx` files (JSON, `schemaVersion: 1`) through native dialogs. Window title shows file name and unsaved marker. Prompt before discarding unsaved changes.
- **Native menu + shortcuts**: ⌘/Ctrl+N, O, S, Shift+S, E (export OBJ); standard Edit/View/Window menus.
- **Media from disk**: native picker or drag-and-drop onto the window. The project stores the file *path*, so media reloads when the project reopens. Missing files show a "relink" state instead of failing silently.
- **OBJ export** via native Save dialog.
- **Presets** stored as JSON in the app's user-data folder (survives reinstalls, not tied to browser storage). Import/export unchanged. Presets never store media.
- **Fully offline**: all JS, CSS, fonts, the Puck model, and scene lighting are bundled. Only the AI assistant needs a network.
- **AI assistant**: user supplies their own Gemini API key in Settings; stored encrypted with the OS keychain (Electron `safeStorage`); the request is made from the main process so the key never reaches the renderer. If no key is set the assistant explains how to add one.

### 3.3 Out of scope for v1.0 (roadmap)
Undo/redo · multiple walls / ceilings / floors · FBX/glTF/USD export · pixel-map and wiring/processor-port planning · power and weight totals · tile library editor · auto-update · code signing/notarisation pipeline.

## 4. Data model

```ts
interface WallConfig {
  tilePreset: string; tileWidth: number; tileHeight: number;        // mm
  tileResolutionX: number; tileResolutionY: number;                // px
  columns: number; rows: number;
  curveMode: 'uniform' | 'individual';
  curveAngle: number; curveAngles: number[];                       // degrees, length = columns − 1
  textureFit: 'stretch' | 'fit-best';
  isCineMode: boolean; focalLength: number;                        // mm
  cameraBrand: string; sensorMode: string; sensorWidth: number; sensorHeight: number; // mm
  cameraPosX: number; cameraPosY: number; cameraPosZ: number;      // m
  cameraRotX: number; cameraRotY: number;                          // tilt, pan (deg)
  showStandIn: boolean; standInPosX: number; standInPosZ: number; standInRotY: number;
}
interface MediaRef { path: string; type: 'image' | 'video' }       // separate from WallConfig
interface ProjectFile { schemaVersion: 1; app: 'o2d-icvfx-led-builder'; config: WallConfig; media: MediaRef | null }
interface CustomPreset { id: string; name: string; createdAt: string; config: WallConfig }
```

Invariants enforced in the store: `columns, rows ≥ 1`; `curveAngles.length === columns − 1`; all
numeric fields finite (invalid input is ignored rather than stored).

Defaults: ROE BP2V2, 10 × 6, flat, Alexa 35 Open Gate, 35mm, camera at (0, 1.6, 8), stand-in off at Z=3.

Conventions: Y-up, metres in the scene, wall base at Y=0 centred on X, front face toward +Z.

## 5. Architecture

```
main process (Node)             preload (contextBridge)        renderer (React)
─ window, native menu           window.api                      ─ Zustand store (config, media, UI)
─ dialogs, file read/write       .project.open/save              ─ R3F viewport
─ presets + settings JSON        .exportObj                      ─ shadcn/Tailwind control panel
─ safeStorage (API key)          .media.pick / pathForFile       ─ pure lib: geometry, camera maths,
─ media:// protocol (ranges)     .presets.load/save                OBJ writer (unit-testable)
─ Gemini HTTPS request           .settings / .ai.generate
                                 .onMenu(action)
```

- `contextIsolation: true`, `nodeIntegration: false`, sandboxed renderer, strict CSP.
- Media is served through a custom `media://` protocol that only serves paths the user explicitly picked, with HTTP range support so video seeking/looping works.
- All IPC channels are typed in one shared file used by main, preload and renderer.

### Stack
| Layer | Choice | Note |
|---|---|---|
| Shell / packaging | Electron Forge, `vite-typescript` template | DMG/ZIP on macOS, Squirrel `.exe` on Windows |
| Language | TypeScript (strict) | shared IPC types |
| UI | React 19 | |
| 3D | three + @react-three/fiber + drei | WebGL renderer |
| State | **Zustand** (added) | one store read by both panels and the R3F scene |
| Styling | Tailwind CSS v4 (Vite plugin) + shadcn/ui + lucide-react | dark theme only |

## 6. UI layout

- Left sidebar (320px): header with logo/title and AI button → Preset Manager (collapsible) → tabs **Layout · Media · Camera · Scene** → Export OBJ pinned under Layout.
- Main area: 3D viewport filling the window; Specifications card top-right (orbit mode); hint line bottom-left; axis gizmo bottom-right; Cine overlay replaces these in Cine Mode.
- macOS: hidden-inset title bar with a draggable strip. Windows: standard frame and menu bar.

## 7. Acceptance checks

1. `npm start` launches the app; `npm run make` produces an installer on the host OS.
2. With networking disabled, everything except the AI assistant works.
3. 10×6 BP2V2 wall reports 1760×1056 px, 5.00×3.00 m, 2.84 mm pitch, 1.86 MP, 60 tiles.
4. Exported OBJ for N×M has 4·N·M vertices and N·M quad faces and matches the web build's output for the same config.
5. Save → quit → reopen restores config and media.
6. Cine Mode: Alexa 35 OG at 35mm shows 43.6°H × 30.7°V.
7. Factory presets apply cleanly with valid camera/sensor selections.

## 8. v1.1 changes

### 8.1 Multiple screens
- A project holds any number of screens. Each has its own geometry (tile spec, columns x rows, curve), name,
  placement and content. The Layout tab lists them; the highlighted one is what Layout and Media edit.
  Clicking a screen in the viewport selects it. Screens can be added, duplicated, renamed and deleted (minimum one).
- **Origin point**: per screen, horizontal Left / Centre / Right and vertical Bottom / Centre / Top. The origin is the
  point of the screen that sits at its X/Y/Z and the pivot it rotates about. For curved walls, Left/Right anchor on
  that edge with the edge column facing +Z.
- **Placement**: position X/Y/Z (m) and rotation yaw / tilt / roll (degrees, applied in that order). Tilt -90 makes a
  ceiling, +90 a floor. Editable numerically or with the viewport gizmo ("Use Gizmo").
- Stats panel shows the selected screen plus totals across all screens.
- OBJ export writes every screen into one file, in world space, one `o` object per screen. (Options added in 9.8.)
- "Look At Screen" and the distance readout use the selected screen's centre.

### 8.2 Scene objects and gizmo
- The Scene tab holds a list of objects: **Stand-In** (Puck), **Car** (built-in generic saloon, 4.7 x 1.85 x 1.45 m,
  length along X), and **imported models** (.obj, .fbx; also by drag-and-drop). Any number of each.
- Each object has name, placement, uniform scale (unit shortcuts m / cm / mm / in for imported files) and visibility.
- Selecting an object (list or viewport click) shows a move / rotate gizmo. W = move, E = rotate, Esc = deselect.
  Orbit view only.
- Imported models are referenced by file path; a missing file shows an amber placeholder box and a Relink action.
  OBJ files get a neutral clay material (no .mtl support); FBX keeps its own materials, but external texture files
  are not loaded.
- The built-in car was procedural geometry in v1.1. It is now a bundled model: see 9.6.

### 8.3 Presets vs project files
- A **screen preset** stores geometry only (tile spec, columns, rows, curve) and is applied to the selected screen.
  The preset manager lives on the Layout tab only. Presets from v1.0 are read as geometry.
- A **project file** (`.icvfx`, `schemaVersion: 2`) stores everything: all screens with placement and content,
  scene objects, and the camera. v1.0 project files open and are upgraded in memory.

### 8.4 Camera presets file
- The camera list is read from `camera-presets.json` in the app's user-data folder, created from the built-in list
  on first launch. Users edit it in a text editor and reload from the Camera menu or tab. Format and rules:
  `docs/CAMERA_PRESETS.md`. Invalid entries are skipped and reported; an unusable file falls back to built-ins.

### 8.5 Test pattern generator (Media tab)
- Content source per screen is **Image / Video** or **Test Pattern**.
- The pattern has one colour cell per LED tile (hue red top-left to violet bottom-right, alternating brightness),
  seam grid, centre cross, full-height circles, corner diagonals, spectrum ring with the O2D mark, a plate with screen
  name / pixel size / physical size / tile count, and a border on the outermost pixels. Optional tile numbers
  (column.row from top-left).
- **Export PNG** writes it at the screen's native resolution (columns x tile px by rows x tile px), e.g. 14x8 BP2V2 =
  2464 x 1408, 34x10 = 5984 x 1760, matching the reference patterns. Screens beyond 16384 px on a side cannot be
  exported as one image.
- The pattern always maps 1:1 to tiles (ignores Stretch / Fit).

### 8.6 Cine Mode viewport controls
| Input | Action |
|---|---|
| Drag (left or right button) | Pan / tilt (slower on long lenses) |
| Shift+drag, or middle drag | Truck / pedestal |
| Wheel | Dolly along the lens axis |
| Alt+wheel | Focal length |
| W A S D | Dolly / truck along the floor (follows pan, ignores tilt) |
| Q / E | Down / up |
| Arrow keys | Pan / tilt |
| Z / X | Focal length -/+ 1mm (Shift: 10mm) |
| Shift / Alt held with keys | 4x faster / 4x finer |

Keys are ignored while typing in a field. The controls are listed at the bottom left of the viewport (see 9.1).

### 8.7 Removed
- The AI assistant and Settings dialog are removed from the UI and menu. The main-process code and the two dialog
  components are kept (`parked/`) for later.

### 8.8 Data model (v2)
See `src/shared/types.ts`: `Project { screens: Screen[]; objects: SceneObject[]; camera: CameraConfig }`,
`Screen = ScreenGeometry + Placement + { id, name, originX, originY, media, textureFit }`,
`ScreenPreset { id, name, createdAt, geometry: ScreenGeometry }`.

## 9. v1.2 changes

### 9.1 Viewport and side panel
- The side panel is wider (376 px) and can be collapsed for a full-window viewport: button in the panel header,
  View > Show / Hide Side Panel, Cmd/Ctrl+B. A button at the top left brings it back.
- The tab bar is taller, with larger icons, and has five tabs: Layout, Media, Camera, Scene, Report.
- **Navigation help** is two short lines at the bottom left of the viewport in both views (in Cine Mode they sit
  under the sensor frame). A `?` button at the bottom right shows or hides them; F1 and
  View > Show / Hide Viewport Help do the same. The setting is an app preference, remembered between launches.
- The wall stats panel (top right) has a minimise button; minimised it shows the screen name and resolution on one
  line. Remembered between launches.
- The outline of the selected screen is a depth-tested perimeter line, so objects in front of the screen hide it.

### 9.2 Selecting and moving
- Click selects a screen or object. **Double-click** selects it and puts the gizmo on it in move mode.
- **W / E** switch the gizmo to move / rotate. With nothing picked up they put the gizmo on the active screen.
  Esc puts it away. Clicking in the viewport takes keyboard focus out of side-panel fields so the keys work.

### 9.3 Snapshot (Cine Mode)
- A Snapshot button at the bottom right of the camera view opens two options and Save Snapshot…:
  - **Crop to sensor**: only the area inside the frame lines. Off saves the whole viewport, with the red frame line
    and the dimmed surround as shown on screen.
  - **Camera info**: the same readout as the viewport (camera and sensor mode, focal-length badge, FOV, aspect
    ratio, distance to the selected screen).
- Both options are stored in the project file (`snapshot`). Navigation help is never part of the image.
- Saved as PNG at the viewport's pixel size, on the viewport's dark backdrop.

### 9.4 Camera bookmarks (Camera tab)
- **Save Current** stores the camera's position, pan / tilt, focal length, body and sensor mode.
- Each bookmark has Go (moves the camera there and enters Cine Mode), an editable name, overwrite with the current
  camera, and delete. Bookmarks are stored in the project file (`bookmarks`).

### 9.5 Test pattern options (Media tab)
- Switches per screen: **Tile numbers**, **Info box** (name and size plate) and **Logo**.
- **Custom Logo…** uses an image file in place of the built-in O2D mark; it is drawn as supplied, in proportion,
  inside the centre ring. The file is referenced by path like other project media (missing files are flagged).
- The hue sweep is no longer a straight ramp: red and orange cover roughly the top-left third and the green band
  is about half as wide. The stops are `HUE_STOPS` in `src/renderer/lib/testPattern.ts`.

### 9.6 Scene objects
- The built-in **Car** is a bundled model (`src/renderer/assets/Car.obj`, Ford Explorer 2011, about
  5.0 x 2.3 x 1.66 m, in metres). It stands side-on to a camera looking down Z, nose toward +X. As the OBJ has no
  material file, part looks (glass, tyres, rims, trim, interior) are assigned by part name.
- Every object has a **base colour** (`color`, `#rrggbb`, optional): picker, eight swatches and Reset.
  - Car: paint only. Stand-in and imported OBJ: the whole model. Imported FBX: keeps the file's own materials
    until a colour is chosen, which then overrides them all.

### 9.7 Report (Report tab, File > Create Report…, Cmd/Ctrl+Shift+E)
- The tab lists the views to include: **3/4 view**, **Top view**, **Current camera**, and one tick per camera
  bookmark (new bookmarks are ticked by default).
- Output is a **PDF** (A4 landscape) and a **Markdown** file with the same name beside it.
  - Page 1: summary tables for screens, cameras and scene objects.
  - Screen details: per screen, LED panel count (columns x rows), panel size, pixel pitch, resolution, dimensions,
    curve (angle per joint or the individual joint angles, total angle, radius for uniform curves, straight-line
    width, depth), origin point, position, rotation and content.
  - One page per view. The 3/4 view frames every screen and visible object from above. The top view is a plan
    with screens drawn in blue (name and size), cameras in red with their horizontal field of view, and a scale
    bar; the front of the stage (+Z) is at the bottom. Camera views are cropped to the sensor with the readout.
- The Markdown file holds the same tables for pasting into other documents; it lists the views but has no images.
- Views are rendered from the live viewport at its current size; gizmos and editing outlines are hidden while they
  are captured. The PDF is printed in the main process from generated HTML in a hidden window with scripting off.
- Only the PDF goes through the save dialog; the Markdown file is written beside it without a separate prompt.

### 9.8 OBJ export options
- Export OBJ opens an options step first.
  - **One file with all screens**: each screen is a named object, placed as in the scene.
  - **A separate file for each screen**: the user picks a folder; files are named `<Screen>_<columns>x<rows>.obj`.
    Existing files with those names are only replaced after confirmation.
  - **Centre at 0, 0, 0** (separate files, or a single-screen project): position and rotation are ignored, so the
    screen's origin point sits at 0, 0, 0 and it faces +Z.

### 9.9 Data model additions
`Project` gains `bookmarks: CameraBookmark[]` (`{ id, name, camera }`) and `snapshot: SnapshotOptions`
(`{ cropToSensor, cameraInfo }`). `SceneObject` gains optional `color`. The pattern form of `ScreenMedia` is
`{ kind: 'pattern', labels, info, logo, logoPath? }`. The file format is still `schemaVersion: 2`; files saved
before these fields existed open with defaults (no bookmarks, both snapshot options on, info box and logo on).

### 9.10 Not yet covered
- FBX import and colour override on imported models have not been tested with real files.
- No Windows build has been made or tested from this machine.
