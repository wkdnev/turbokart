# Turbo Kart GP Course Designer — Architecture Review and Implementation Plan

**Status:** Proposed
**Review date:** 21 July 2026
**Purpose:** Define a completely separate Course Designer application that lets a user assemble, decorate, test, package and submit courses to Turbo Kart GP through a graphical interface.

---

## 1. Executive decision

Yes, this is possible.

The existing game already generates a playable course from a comparatively small data definition. Its centreline, road texture, physics surfaces, checkpoints, starting grid, item boxes, boost pads and scenery are all derived at runtime. This is a strong foundation for an editor.

However, the current track definition is a JavaScript object inside `js/data.js`, and its builder is coupled to game globals and hard-coded themes. It is not yet safe or stable enough to accept user-created content. A designer should therefore **not** edit `TRACKS`, load game scripts directly, or write executable JavaScript. It should produce a versioned, validated, data-only course package. The game should gain a small import adapter that reads this package through an explicit boundary.

The required high-level design is:

```text
┌────────────────────────────────────┐
│ Separate Course Designer           │
│                                    │
│ piece editor → validation → test   │
│ asset library → preview → package  │
└─────────────────┬──────────────────┘
                  │ .tkcourse package or submission API
                  │ (JSON + PNG/WebP + metadata; never JavaScript)
┌─────────────────▼──────────────────┐
│ Course intake / catalogue          │
│ schema → security → gameplay QA    │
│ draft → review → published         │
└─────────────────┬──────────────────┘
                  │ approved, immutable course revision
┌─────────────────▼──────────────────┐
│ Turbo Kart GP                      │
│ CourseSource → CourseCompiler      │
│ existing race runtime              │
└────────────────────────────────────┘
```

“Totally separate” should mean:

- The Course Designer has its own entry point, source tree, build, tests, storage and deployment.
- It does not import the main game's menus, state machine, audio, input or race UI.
- The main game does not contain editor screens or editor dependencies.
- The only shared boundary is a documented, versioned course-package specification and compatibility fixtures.
- The game remains playable when the designer, submission service or custom-course store is unavailable.

The recommended production arrangement is a sibling repository or separately deployed application. It may temporarily live in a top-level `course-designer/` folder while being built, provided its package/build boundary is independent.

---

## 2. Review scope

This plan is based on a review of the current track-related architecture in:

- `js/data.js` — built-in course definitions and time-trial keys.
- `js/track.js` — spline generation, surface rasterisation, visual map generation, course objects and starting grid.
- `js/mode7.js` — world-map texture upload and Mode-7 ground rendering.
- `js/race.js` — race construction, billboard rendering, course hazards, HUD and minimap.
- `js/racer.js` — tyre surface sampling, centreline progress, checkpoints, lap counting, AI/recovery dependencies.
- `js/sprites.js` — procedural scenery and optional authored raster assets.
- `js/game.js` — course selection, race launch, Grand Prix sequencing and browser persistence.
- `js/util.js` — closed Catmull-Rom spline and random helpers.
- `index.html` and `js/main.js` — global-script boot and static, build-free deployment.
- `tests/physics.test.js`, `tests/race-smoke.test.js` and `tests/graphics-smoke.test.js` — current regression coverage.
- `tools/render_track_layout.py` — current top-down track-layout audit utility.

This is an architecture and delivery plan. It intentionally does not place editor code inside the game.

---

## 3. Current game architecture

### 3.1 Runtime overview

The game is a static browser application using global JavaScript objects rather than modules or a bundler. Startup loads scripts in a fixed order from `index.html`. `Game.startRace()` passes a numeric `trackIdx` to `Race`; `Race` creates `new Track(trackIdx)`; `Track` looks up `TRACKS[trackIdx]` and compiles the course in memory.

The compiled `Track` contains:

- A closed, evenly sampled racing line (`xs`, `ys`) at approximately eight world units per sample.
- A one-byte-per-world-unit physics surface grid.
- A 2×-resolution visual map canvas used as the Mode-7 texture.
- A generated sky canvas.
- Checkpoint and sector indices.
- Starting-grid positions.
- Item boxes, boost pads, decorations, landmarks and moving cattle.

The game then uploads the map canvas to WebGL, or uses it in the software renderer. Trackside objects are projected as camera-facing 2D billboards.

### 3.2 Existing authored track data

The current `TRACKS` objects use the following concepts:

| Current field | Meaning | Editor treatment |
|---|---|---|
| `name`, `sub` | Display metadata | Metadata form with length/character validation |
| `music` | Optional in-repository MP3 path | Catalogue ID only; do not accept arbitrary paths in public packages |
| `size` | Square world dimensions; defaults to 1024 | Canvas preset with strict performance limits |
| `roadW` | Global road width; defaults to 96 | Default width control; add per-segment widths in the new format |
| `pts` | Closed Catmull-Rom control-point loop | Canonical centreline created by pieces or direct node editing |
| `road`, `edge`, `ground`, `speck` | Procedural map colours | Theme controls or approved theme preset |
| `sky` | Gradient colours and a hard-coded `kind` | Versioned sky preset and constrained overrides |
| `fog`, `voidC` | Mode-7 distance/out-of-bounds colours | Colour controls with preview |
| `voidFall` | Off-map/ground is falling void | Base surface selection |
| `items` | Fractions along centreline | Item-row components snapped to the route |
| `boosts` | Fractions along centreline | Boost-zone components with visible footprint |
| `ice` | Fractions along centreline | Surface-zone components |
| `water` | Circular water areas | General surface-shape tool |
| `roadAreas` | Extra polygonal driveable areas | Junction/widening/roundabout road shapes |
| `roadIslands` | Ellipse or polygon grass cut-outs | Island/cut-out components, including merged islands |
| `mudPens` | Farm-only decorative ellipses | General ground-overlay components |
| `landmarks` | Explicit world-position billboards | Asset instances on a scenery layer |
| `cows` | Static or centreline-relative animated objects | Later hazard/NPC component; catalogue-driven behavior only |

The first five built-in courses mostly use a small centreline and a procedural theme. Moo Moo Meadows demonstrates more advanced authoring: a 1536-unit world, a wider road, irregular road polygons, multiple physical green islands, explicit landmarks, a mud pen and cattle.

### 3.3 Geometry and surface compilation

`Track` currently performs these operations in order:

1. Interpolates the control points with a closed Catmull-Rom spline using 28 samples per segment.
2. Resamples that line into roughly eight-unit intervals.
3. Creates fixed checkpoints at 18%, 38%, 58% and 78% of the line, and timing sectors at one-third and two-thirds.
4. Allocates a `Uint8Array(size × size)` surface grid.
5. Fills the grid with off-road or void.
6. Stamps water circles.
7. Stamps the road ribbon.
8. Stamps additional road polygons.
9. Stamps off-road road islands over the road.
10. Stamps ice and boost zones.
11. Draws an equivalent visual map to a canvas.

Surface codes currently include road, off-road, ice, water, boost, void and wall. Four tyre probes sample this map, so an edge can progressively reduce grip rather than behaving as a single centre-point toggle.

The ordering of stamps is behaviorally significant. It must become a declared layer/priority rule in the format, not an accidental consequence of code order.

### 3.4 AI, lap and recovery coupling

All important race logic assumes one canonical closed centreline:

- AI aims toward future indices on the line and offsets laterally from it.
- Corner anticipation derives radius from changes in centreline tangent.
- Race progress uses the nearest centreline index.
- Recovery places a fallen kart back on its current centreline index.
- Wrong-way detection compares centreline progress.
- Ordered checkpoints are indices on that same line.
- Grid positions are generated behind centreline index zero.

This means broad junctions, roundabouts and visually split paths can exist through `roadAreas` and `roadIslands`, but only one path is the official lap/AI route. A driver may use a side of the widened road if it reconnects cleanly, but true graph-based alternate routes are not supported yet.

### 3.5 Visuals and 2D assets

The ground is not a collection of tile sprites today. It is drawn procedurally into a large canvas. Course themes and sky styles are selected through hard-coded branches such as `tree`, `palm`, `pine`, `cactus`, `pillar` and `farm`.

Trackside objects are 2D billboards. Most are procedurally generated canvases stored in `SPR.decos` and `SPR.landmarks`; a few use PNG files with procedural fallbacks. Billboard dimensions and special asset lookups are hard-coded in `Race.render()`.

Adding user trees is therefore feasible, but it requires an asset catalogue and metadata. An image alone is insufficient: the renderer also needs its anchor, world height, width, collision footprint, layer, animation and shadow behavior.

### 3.6 Persistence and course identity

Built-in courses are addressed by array index. Selection menus, Grand Prix order, music fallback and time-trial records depend on that index. This is unsuitable for imported courses because reordering or deleting an entry would change its identity.

Custom courses require stable IDs and immutable revisions, for example:

```text
course ID: 01J2Q7K6T7J4QNA9V1Y8S1D2R3
revision: 7
content hash: sha256:...
```

Time-trial and ghost keys must incorporate course ID plus physics-affecting revision/hash.

### 3.7 Current strengths to retain

- One definition produces both visual and physical surfaces.
- Tyre-level surface sampling rewards track accuracy.
- Centreline-driven AI and recovery are simple and proven.
- Mode-7 rendering accepts different square map sizes.
- Billboard scenery is a good fit for user-added transparent 2D assets.
- Existing Node smoke tests can be extended into headless course certification.
- The game has no mandatory server or build dependency.

### 3.8 Current blockers to accepting user courses

- Course definitions are executable JavaScript, not validated data.
- `Track` accepts an array index rather than a definition/source object.
- Builder code depends on globals (`TRACKS`, `U`, `SPR`, `MODE7`).
- Theme, landmark dimensions and asset paths are hard-coded.
- Procedural decoration uses `Math.random()`, so two builds of the same course are not visually identical.
- Surface-map and 2× visual-canvas memory scale quadratically with world size.
- There is no schema, package format, migration policy or compatibility version.
- There is no undoable editor model, draft persistence or asset import pipeline.
- There is no course intake, trust boundary, moderation or publication state.
- There are no geometry checks for spline loops, tight curvature, overlap, road clearance or valid starting grids.
- Alternative routes are not understood by AI, lap counting or recovery.
- Course menus assume a short fixed `TRACKS` array.

---

## 4. Product scope

### 4.1 Primary user outcome

A creator can open a separate Course Designer, build a closed racing course from reusable pieces, refine it visually, add approved or imported 2D scenery, test it, fix validation errors and click **Submit to Game**. The submission is reviewed or automatically certified and becomes a selectable custom course without manually editing JavaScript.

### 4.2 Release-one capabilities

- New course, open draft, duplicate, rename and delete draft.
- Assemble a route from straight, curve, chicane, S-bend and hairpin pieces.
- Close and smooth the route.
- Move spline nodes and handles in an advanced mode.
- Set road width globally and locally.
- Add widened road areas and grass islands, including roundabout-like layouts.
- Paint or shape road, off-road, ice, boost, water, mud and void zones.
- Place item-box rows, start/finish line, checkpoints and sectors.
- Place built-in trees, rocks, fences, flowers, buildings and landmarks.
- Import constrained PNG/WebP billboard assets and configure them through a safe GUI.
- Pan, zoom, select, transform, duplicate, align, group, lock and layer objects.
- Undo/redo all authoring actions.
- Autosave drafts locally.
- Preview the exact compiled surface map, minimap and chase-camera view.
- Run a test drive and an automated AI lap test.
- Validate and package the course.
- Export/import a `.tkcourse` file.
- Submit the package through a GUI.

### 4.3 Explicit non-goals for release one

- Editing racers, kart physics, items or game rules.
- Executing creator-provided code, shaders or behavior scripts.
- Arbitrary audio upload in the public pipeline.
- A 3D mesh editor.
- Real-time multiplayer editing.
- True route graphs, optional shortcuts or branching AI paths.
- Publishing directly to all players without validation/review.

### 4.4 Later capabilities

- True branch/shortcut route graphs.
- Reusable community asset packs.
- Animated sprite sheets.
- Behavior components selected from an approved catalogue.
- Online collaboration and version history.
- Terrain brushes, stamps and richer material layers.
- Featured-course curation, ratings and discovery.

---

## 5. Separation architecture

### 5.1 Recommended project boundaries

Use three separately versioned components:

1. **Course Designer** — standalone web application.
2. **Course Format** — specification, JSON Schemas and compatibility fixtures; contains no UI and no game globals.
3. **Game Course Adapter** — a small Turbo Kart GP integration that converts a validated package into the runtime model.

Recommended physical layout during development:

```text
course-designer/                 # independent package/repository
  package.json
  src/
    app/
    document/
    geometry/
    compiler/
    renderer/
    assets/
    validation/
    persistence/
    submission/
    test-drive/
  public/
  tests/

course-format/                   # independent data contract/package
  schemas/
    manifest-v1.schema.json
    course-v1.schema.json
    asset-v1.schema.json
  fixtures/
    valid/
    invalid/
  SPECIFICATION.md
  CHANGELOG.md

2d_snes_mk/                      # existing game remains separate
  js/custom-courses/
    course-source.js             # catalogue abstraction
    package-reader.js            # safe package intake
    course-adapter.js            # package → runtime definition
  ...existing game files...
```

For strict isolation, `course-designer` and `course-format` should ultimately be separate repositories and deployments. If they begin inside this workspace, they must still use separate manifests, build outputs and tests; the designer must not be added to the game's `index.html`.

### 5.2 Shared logic policy

The designer needs previews that match the game, but copying geometry algorithms risks drift. The shared portion should be a small, pure **Course Compiler**, not the whole game:

- Input: validated data objects and an explicit deterministic seed.
- Output: sampled route, surface raster, visual draw model, grid, gates, warnings and derived metrics.
- No DOM, game state, audio, local storage, network or global variables.
- Canvas/WebGL adapters are supplied by each application.
- Versioned compiler behavior is recorded in the package manifest.

If extracting a shared compiler immediately is too disruptive, release one may use two implementations tested against golden fixtures. Extraction should still be completed before public publishing, because an “editor-valid/game-invalid” mismatch is unacceptable.

### 5.3 Main-game change budget

The main game needs integration, but no editor functionality:

- Change `Track` to accept a resolved course definition plus identity, while retaining a compatibility wrapper for built-in numeric indices.
- Add `CourseSource` implementations for built-in and imported/published courses.
- Replace direct menu dependence on `TRACKS.length` with a course catalogue view model.
- Replace index-based custom-course persistence keys with stable course IDs and revision hashes.
- Register per-course asset catalogues instead of hard-coded paths/dimensions.
- Show origin, version and compatibility status in course selection.
- Fail closed with a clear message if a package is invalid or unsupported.

Grand Prix can continue to use a fixed built-in playlist initially. Custom courses should first appear in VS Race and Time Trial. Custom championship playlists can be added later.

---

## 6. Canonical course document

### 6.1 Design principles

- JSON data only; never functions or JavaScript expressions.
- Stable IDs for every editable entity to support undo, migrations and precise errors.
- World coordinates independent of editor pixels and screen resolution.
- Explicit layer order and surface priority.
- Source document separated from compiled/derived output.
- Unknown fields rejected in published packages unless explicitly reserved for forward compatibility.
- Format and compiler versions declared separately.

### 6.2 Coordinate system

- Origin is the top-left of a square world.
- Positive X points right; positive Y points down, matching the current canvas and Mode-7 texture.
- Angles are radians in stored data, clockwise in screen/world coordinates; the GUI may display degrees.
- Distances are world units. Current standard kart dimensions and road width establish the scale.
- Release-one approved world sizes should be presets rather than arbitrary values: 1024 and 1536 initially.
- A 2048 preset should only be enabled after memory and low-end device profiling.

### 6.3 Proposed package contents

```text
my-course.tkcourse               # ZIP container with a custom extension
  manifest.json
  course.json
  assets/
    oak-tree.webp
    barn.png
  previews/
    thumbnail.webp
    minimap.webp
  reports/
    validation.json
```

The source draft may also contain editor-only information. Published packages should exclude private history and unnecessary editor caches.

### 6.4 Example manifest

```json
{
  "packageType": "turbo-kart-course",
  "formatVersion": "1.0.0",
  "compilerVersion": "1.0.0",
  "courseId": "01J2Q7K6T7J4QNA9V1Y8S1D2R3",
  "revision": 1,
  "title": "Willow Roundabout",
  "author": { "displayName": "Creator" },
  "minGameVersion": "1.0.0",
  "seed": 18472961,
  "entry": "course.json",
  "assets": [
    {
      "id": "asset.oak-tree",
      "path": "assets/oak-tree.webp",
      "mediaType": "image/webp",
      "sha256": "...",
      "bytes": 48218
    }
  ]
}
```

### 6.5 Example course document

```json
{
  "id": "01J2Q7K6T7J4QNA9V1Y8S1D2R3",
  "title": "Willow Roundabout",
  "subtitle": "Creator Cup",
  "world": { "width": 1536, "height": 1536, "baseSurface": "offroad" },
  "theme": {
    "preset": "pasture",
    "roadColor": "#d9a43a",
    "edgeColor": "#7d4c23",
    "groundColor": "#25a43a",
    "fogColor": [0.72, 0.91, 0.99],
    "voidColor": [0.16, 0.64, 0.24]
  },
  "route": {
    "type": "closed-spline",
    "defaultWidth": 108,
    "nodes": [
      { "id": "node.1", "x": 420, "y": 1320 },
      { "id": "node.2", "x": 650, "y": 1326 },
      { "id": "node.3", "x": 895, "y": 1270 }
    ]
  },
  "areas": [
    {
      "id": "area.roundabout",
      "operation": "add",
      "surface": "road",
      "shape": { "type": "polygon", "points": [[760, 1180], [980, 1040], [1120, 1200]] },
      "priority": 100
    },
    {
      "id": "island.1",
      "operation": "replace",
      "surface": "offroad",
      "shape": { "type": "ellipse", "x": 900, "y": 1160, "rx": 55, "ry": 48, "rotation": 0.1 },
      "priority": 200
    }
  ],
  "gates": [
    { "id": "start", "type": "start-finish", "routeT": 0 },
    { "id": "checkpoint.1", "type": "checkpoint", "routeT": 0.2 }
  ],
  "placements": [
    {
      "id": "tree.1",
      "assetId": "asset.oak-tree",
      "x": 740,
      "y": 1120,
      "scale": 1,
      "rotation": 0,
      "layer": "scenery"
    }
  ]
}
```

The real schema should require enough nodes to make a closed course; the abbreviated example is illustrative only.

### 6.6 Source versus compiled representation

Store both concepts separately:

- **Source document:** editable pieces, spline nodes, shapes and placements.
- **Compiled result:** evenly sampled route, raster surfaces, derived grid, checkpoint indices, calculated bounds and asset draw list.

Only the source is authoritative. Compiled data may be cached for speed but must include the compiler version and source content hash. The game must rebuild it when those do not match.

---

## 7. Piece-based track construction

### 7.1 Piece model

Track pieces should be creator-friendly templates that compile into the canonical spline. Each piece contains:

- Entry transform and exit transform.
- One or more local spline nodes/handles.
- Nominal length.
- Start and end road width.
- Expected safe-speed/radius range.
- Optional recommended scenery/socket locations.
- Tags such as `straight`, `gentle`, `technical`, `hairpin` or `junction`.

The piece is not the runtime format. After connection, its transformed nodes become the course route. This retains compatibility with current Catmull-Rom-based racing logic while giving the user a construction-kit experience.

### 7.2 Initial piece library

- Short, medium and long straight.
- 15°, 30°, 45°, 60° and 90° gentle curves in both directions.
- Tight 45°, 90°, 135° and 180° turns in both directions.
- Increasing/decreasing-radius turns.
- S-bend and chicane in both directions.
- Hairpin in both directions.
- Wide plaza/junction.
- Roundabout area with one to four configurable islands.
- Start/finish straight with safe 18-kart grid allowance.
- Width transition and passing-zone widening.

Angles should be presets, not a limitation. The properties panel can adjust bend angle, radius, length and width continuously.

### 7.3 Connection behavior

- Dragging a piece near an open end reveals a snap preview.
- Snapping matches position and tangent and optionally matches road width.
- The editor highlights an abrupt curvature or width discontinuity before committing.
- Closing the loop offers `Exact`, `Smooth closure` and `Insert transition` options.
- Closure never silently moves locked pieces.
- A connected piece chain has one declared forward direction.
- Deleting a middle piece asks whether to bridge, leave two open chains or cancel.

### 7.4 Advanced spline mode

Experienced creators need direct control:

- Add, delete and move route nodes.
- Smooth, corner and auto handles.
- Curvature overlay and estimated maximum clean speed.
- Per-span width.
- Numerical position, tangent, length and radius fields.
- Lock position, tangent or width.

The editor should display the actual compiled spline and road envelope, not only control polygons.

### 7.5 Junctions, islands and roundabouts

Release one should reproduce layouts like the widened lower section of Moo Moo Meadows with:

- An added-road polygon or plaza.
- Multiple ellipse/polygon off-road islands stamped above it.
- An island that can intersect/merge with the outside ground.
- A clearly drawn canonical racing line through the driveable area.

The validator must warn when a visually open path is far from the canonical line, because recovery and AI still use that line.

### 7.6 True alternate routes — later route-graph phase

Real shortcuts and split routes require more than additional yellow road. Add them only with:

- A directed route graph with start, merge and branch nodes.
- One or more AI lane splines per edge.
- Gate sets that accept every legal route but reject cuts.
- A progress mapping from every route edge into canonical lap distance.
- Route-aware nearest-edge search and recovery.
- Branch choice and lookahead for AI.
- Minimap representation and wrong-way rules.
- Ghost replay compatibility across route choices.

Until that exists, the editor should label these shapes **widened road / visual route choice**, not **shortcut**.

---

## 8. Surface and environment editing

### 8.1 Surface tools

- Select/transform polygon, ellipse and rectangle shapes.
- Pen tool for polygons with vertex editing.
- Brush tool may be added later, but should convert strokes into bounded vector shapes.
- Operations: add, subtract/replace and intersect.
- Surface types: road, off-road, ice, water, boost, void and wall.
- Explicit numerical priority with a friendly layer ordering UI.
- Toggle visible texture, physics surface and both.

### 8.2 Road styling

- Material preset: asphalt, dirt, sand, snow/ice, neon, pasture dirt.
- Road/edge colours within preset constraints.
- Edge treatment: kerb, timber fence, soft shoulder or none.
- Optional wear intensity and a deterministic seed.
- Groove/skid/repair intensity.
- Start-line style.

The current procedural theme branches should become data-driven renderer presets. A custom course references a preset ID and constrained parameters; it does not supply drawing code.

### 8.3 Sky and horizon

- Presets matching current day, sunset, snow, desert, farm and space skies.
- Editable top/bottom colours and fog within safe ranges.
- Horizon preview at representative camera headings.
- Future custom panoramic backgrounds must use validated raster assets, seamless-wrap metadata and strict dimensions.

### 8.4 Gameplay components

- Start/finish gate.
- Checkpoint gate.
- Sector gate.
- Item-box row with count, spacing and lateral offset.
- Boost pad with length and width.
- Ice patch or other surface zone.
- Water/void rescue zone.
- Approved static obstacle.
- Approved animated hazard in a later release.

Components snapped to the route should store a normalized route position plus lateral/longitudinal offset. Free-position components store world coordinates. This allows route edits to move associated components predictably.

---

## 9. 2D asset system

### 9.1 Asset catalogue

Every scenery asset must have an entry similar to:

```json
{
  "id": "asset.oak-tree",
  "kind": "billboard",
  "image": "assets/oak-tree.webp",
  "pixelSize": { "width": 256, "height": 384 },
  "worldSize": { "width": 22, "height": 33 },
  "anchor": { "x": 0.5, "y": 1.0 },
  "shadow": { "kind": "ellipse", "width": 0.7, "opacity": 0.5 },
  "collision": { "kind": "none" },
  "layer": "scenery",
  "allowScale": { "min": 0.5, "max": 2.0 },
  "allowMirror": true
}
```

This replaces the hard-coded dimension table in `Race.render()` and special image lookups in `SPR.external`.

### 9.2 Built-in assets

Create a searchable palette with categories:

- Trees and bushes.
- Flowers and ground clutter.
- Rocks, crystals, coral and cacti.
- Fences, signs, crates and hay.
- Buildings and large landmarks.
- Theme-specific decorative props.
- Gameplay markers visible only in the editor.

Existing procedural sprites can be exported to approved raster assets or exposed as built-in catalogue entries through game-side renderer adapters. Rasterising them is the cleaner cross-application choice.

### 9.3 User asset import

The import wizard should:

1. Accept PNG or WebP only in release one.
2. Verify file signature rather than trusting extension/MIME.
3. Decode the image and reject corrupt or excessive dimensions.
4. Display transparency and edge-fringing previews on light/dark backgrounds.
5. Let the creator set the ground anchor.
6. Let the creator set nominal world height and constrained scale range.
7. Generate a shadow preview.
8. Optionally define a simple circle/rectangle collision footprint.
9. Create thumbnails and optimised derivatives.
10. Store a content hash and original attribution/licence declaration.

SVG, HTML, remote URLs, shaders and scripts should not be accepted from creators. They introduce active-content and supply-chain risks.

### 9.4 Billboard behavior

Release one assets always face the camera, matching current scenery. Rotation in the top-down editor controls placement/orientation metadata but has no visible effect for a symmetric billboard unless the asset supports directional frames.

Later animation support can define a bounded sprite sheet:

- Frame width/height and count.
- Frames per second.
- Loop/ping-pong/once.
- Optional 4/8-direction view sets.
- No custom logic.

### 9.5 Placement and performance

- Show sprite footprint and anchor in top-down view.
- Preview apparent chase-camera height.
- Provide scatter along route, within polygon and in clusters.
- Scattering must use a stored seed and may be baked into explicit placements before publishing.
- Enforce per-course and per-view billboard budgets.
- Warn about overdraw caused by many large transparent sprites.

---

## 10. Course Designer GUI

### 10.1 Main layout

```text
┌────────────────────────────────────────────────────────────────────┐
│ File  Edit  View  Test  Validate  Export            Submit to Game │
├───────────────┬───────────────────────────────┬────────────────────┤
│ Palette       │                               │ Properties         │
│ Track pieces  │       Top-down canvas         │ Transform          │
│ Surfaces      │                               │ Geometry           │
│ Gameplay      │                               │ Appearance         │
│ Scenery       │                               │ Asset metadata     │
├───────────────┴───────────────────────────────┴────────────────────┤
│ Layers / route graph    Validation issues    Derived course stats │
└────────────────────────────────────────────────────────────────────┘
```

### 10.2 Core interactions

- Mouse/touchpad pan and wheel/pinch zoom.
- Box/lasso selection and additive selection.
- Move, rotate and scale gizmos with configurable snapping.
- Grid, angle, tangent, endpoint and route snapping.
- Context menu for duplicate, align, group, lock and convert.
- Breadcrumb/isolation mode for editing a group or piece.
- Keyboard shortcuts with an always-available shortcut panel.
- Full command-based undo/redo, including imports and bulk scatters.
- Autosave status and recovery after a crash/reload.

### 10.3 View modes

- **Design:** styled map with selection controls.
- **Spline:** nodes, tangents, widths and curvature.
- **Physics:** exact surface codes and tyre-scale edge view.
- **Gameplay:** gates, boxes, boosts, grid, AI line and recovery points.
- **Scenery:** anchors, footprints, layers and density.
- **Minimap:** final in-game framing.
- **Chase preview:** exact or compatibility-tested Mode-7 preview.
- **Validation heatmap:** errors, warnings and route clearance.

### 10.4 Accessibility and input

- All property values editable numerically without precise dragging.
- Keyboard navigation for palettes and panels.
- High-contrast selection and surface palettes.
- Do not communicate validation solely by colour.
- Scalable UI text.
- Reduced-animation option.
- Screen-reader labels for controls, assets and issue list.

---

## 11. Validation and certification

Validation has four layers. Export may allow warnings; submission must block on errors.

### 11.1 Structural validation

- Manifest/course/asset JSON matches the supported schema exactly.
- Required IDs are present and unique.
- Numbers are finite and within bounds.
- Colours and enumerations are valid.
- Referenced assets exist and match declared hashes.
- Package and compiler versions are supported.

### 11.2 Geometry validation

- Route is closed and has enough non-duplicate nodes.
- Route and road envelope stay inside world bounds with a safety margin.
- No zero-length spans or NaN tangents.
- Minimum bend radius is compatible with at least one kart at a safe speed.
- Abrupt curvature and road-width changes are flagged.
- Self-intersections are intentional road areas, not accidental spline crossings.
- Road islands have valid, non-self-intersecting polygons and positive ellipses.
- Surface shapes are bounded and use supported priority rules.
- The start line has sufficient straight length and width for 18 grid slots.

### 11.3 Gameplay validation

- Every grid slot is on a driveable surface.
- Centreline samples are on road/ice/boost, never water, void or off-road.
- Item boxes and boost pads are reachable and on compatible surfaces.
- Checkpoints occur in forward order and gates span the road.
- A complete lap cannot be counted without crossing every checkpoint.
- Recovery points are driveable, correctly oriented and clear of static collisions.
- AI completes three laps within a time budget for all representative handling profiles.
- AI does not remain stuck, oscillate indefinitely or leave the map.
- A player test kart can complete a lap without unavoidable hazards.
- Wrong-way detection remains stable at close parallel sections.
- Widened areas show the distance from canonical route; excessive distance is a warning/error.

### 11.4 Visual/performance validation

- Visual map compiles within time and memory budgets.
- Texture dimensions work in WebGL 1 and the software fallback.
- Asset count, decoded pixels, compressed bytes and transparency overdraw remain within budgets.
- No missing asset, zero-size billboard or invalid anchor.
- Minimap remains legible at the in-game HUD size.
- Scenery does not obstruct the starting grid or hide critical road for a sustained interval.
- Fog and road/ground colours maintain usable contrast.

### 11.5 Initial budgets to benchmark and ratify

| Resource | Proposed release-one limit |
|---|---:|
| World size | 1024 or 1536 square |
| Visual map | 2× world size per axis |
| Source control nodes | 256 |
| Vector surface shapes | 256 |
| Explicit scenery placements | 1,000 |
| Large landmarks | 24 |
| Custom raster files | 64 |
| Individual raster dimension | 2048 × 2048 px |
| Total compressed custom assets | 25 MB |
| Total decoded custom pixels | 64 megapixels |
| Package uncompressed size | 100 MB |

These are starting values, not assumptions. Profile representative low-end hardware before freezing them. The 1536 world already creates a 3072×3072 visual canvas plus a 2.36-million-cell surface grid; larger worlds grow quadratically.

### 11.6 Issue severity

- **Error:** unsafe, invalid or cannot complete a certified race; blocks submission.
- **Warning:** playable but risky, poor-performing or likely confusing; requires acknowledgement.
- **Suggestion:** quality recommendation; does not block.

Clicking an issue should select and frame the offending entity. Every message should explain what failed, why it matters and how to fix it.

---

## 12. Preview and play-testing

### 12.1 Preview fidelity

The top-down editor is not sufficient. The creator needs an exact chase-camera preview because sprite scale, horizon fog, road width and curve readability differ greatly from overhead view.

Provide:

- Fast design preview using editor rendering.
- Exact compiled surface and minimap preview.
- Embedded test-drive runtime using the shared compiler and a minimal race harness.
- Compatibility tests that compare designer compiler output with game compiler output for golden courses.

Do not embed the full main-game page or depend on its menu state. The test harness should load one course, one kart and only the systems required to drive and validate it.

### 12.2 Test-drive controls

- Drive, brake, steer and drift with the same physics constants as the game.
- Reset to last safe point.
- Free camera and chase camera.
- Toggle route, surface, gates, asset anchors and collision overlays.
- Record a lap and display splits, off-road time and reset count.
- Jump directly to a selected route position.

### 12.3 Automated certification run

Run deterministic simulations using:

- A high-handling kart profile.
- A low-handling/high-speed profile.
- A balanced profile.
- Multiple AI lateral offsets where road width permits.

Capture completion time, stuck events, water/void falls, recovery events, maximum route deviation, checkpoint order and frame/compile timings. Attach the report to the submitted revision.

---

## 13. Draft persistence, export and import

### 13.1 Local drafts

Use IndexedDB, not only `localStorage`, because image blobs and history exceed local-storage limits. Store:

- Source document snapshots.
- Imported original/optimised asset blobs.
- Thumbnail and minimap.
- Undo journal or periodic snapshots.
- Last validation report.
- Application and schema versions.

Autosave after a short idle period and before navigation. Keep at least one previous recovery snapshot.

### 13.2 File workflow

- **Save draft:** persists locally.
- **Export source:** downloads a `.tkcourse` containing editable source.
- **Export certified package:** enabled after validation and deterministic compile.
- **Import:** reads a package into a new draft; never overwrites an existing draft without confirmation.
- **Duplicate:** generates a new course ID and preserves attribution lineage.

Browser security normally prevents a separate web application from writing directly into the game directory. File download/import or a network API is the correct boundary.

---

## 14. GUI submission to the game

### 14.1 Recommended production workflow

The **Submit to Game** button should run this sequence:

1. Save the current draft.
2. Run structural, geometry, gameplay and performance validation.
3. Build the deterministic package and compute hashes.
4. Show title, author, licence/attribution, preview and validation summary.
5. Ask the user to confirm submission.
6. Upload package metadata and bytes to a course-intake API.
7. Receive and show a submission ID and status.
8. Server independently unpacks, scans, validates and recompiles the package.
9. Submission moves through `draft → validating → needs changes/review → approved → published`.
10. The game catalogue exposes only approved, compatible, immutable revisions.

The designer should offer **Update existing submission** only when the creator owns it. Each update creates a new revision; existing time-trial results continue to reference the previous physics hash.

### 14.2 Local/offline first delivery

Before a backend exists, the GUI can still satisfy the workflow:

- Designer: **Export to Game** downloads a certified `.tkcourse`.
- Main game: a separate **Import Course** file picker accepts it into IndexedDB.
- The imported course appears in a `LOCAL COURSES` catalogue in VS and Time Trial.
- Invalid packages are rejected with a report.

If both applications are hosted on controlled origins, an optional explicit “Open in Game” handoff can use `postMessage` or a registered file handler. The receiving game must still revalidate the package. Cross-window messaging is transport, not trust.

### 14.3 Submission API outline

```text
POST   /v1/course-submissions              create submission
PUT    /v1/course-submissions/{id}/package upload revision package
POST   /v1/course-submissions/{id}/finalize
GET    /v1/course-submissions/{id}         read validation/review status
GET    /v1/courses                         published catalogue
GET    /v1/courses/{id}/revisions/{rev}    immutable approved package
```

Use resumable/object-storage upload for larger packages. Authentication and author identity are required for public submission, but not for local export.

### 14.4 Moderation

Automated checks cannot determine whether uploaded art is offensive, infringing or impersonating another creator. Public publishing needs:

- Preview/contact-sheet generation.
- Title/description filtering.
- Asset review queue.
- Licence and attribution declaration.
- Report/takedown capability.
- Audit log for approvals and rejections.

---

## 15. Security model

Treat every course package as hostile input.

- Never execute package content.
- Accept only known JSON fields and constrained raster formats.
- Verify ZIP paths; reject absolute paths, `..`, links and duplicate/conflicting names.
- Limit entry count, compressed size, uncompressed size and compression ratio to prevent ZIP bombs.
- Verify content signatures, dimensions, decode success and hashes.
- Reject external URLs and path traversal.
- Re-encode images server-side for published courses.
- Strip unnecessary metadata.
- Enforce finite numeric values and bounded arrays before allocating memory.
- Compile in a worker or isolated process with CPU/memory/time limits.
- Use a strict Content Security Policy and do not create DOM from course strings.
- Keep draft and published stores separate.
- Sign or hash approved catalogue entries so corruption is detectable.
- Revalidate in the game even after server approval, because cached files can be incomplete or incompatible.

---

## 16. Required game-side refactoring

### 16.1 Course identity and source

Introduce an interface conceptually like:

```js
CourseSource.list()                   // metadata only
CourseSource.load(courseId, revision) // validated source/package
CourseCompiler.compile(course)        // runtime data
```

Built-in definitions remain a `BuiltInCourseSource`; local imports use `LocalCourseSource`; published courses use `RemoteCourseSource` with caching.

### 16.2 Track constructor

Move from:

```js
new Track(trackIdx)
```

to:

```js
new Track({ identity, definition, assets, compilerVersion })
```

Keep a transitional `Track.fromBuiltInIndex(index)` so existing modes and tests can migrate gradually.

### 16.3 Asset rendering

Replace hard-coded scenery dimension maps and file-name special cases with resolved asset descriptors. Built-in procedural fallbacks may remain for built-in courses, but custom courses should resolve every asset through their package/catalogue.

### 16.4 Determinism

Replace course-building calls to `Math.random()` with a seeded generator scoped to course compilation. Better still, bake final scenery placements into the source. Random particle effects during racing do not affect course identity and may remain non-deterministic.

### 16.5 Persistence migration

Use a key such as:

```text
tt:v2:<courseId>:<physicsHash>:<characterId>
```

Retain a lookup/migration path for existing built-in index-based records. Cosmetic-only course revisions may share a physics hash; geometry/surface/checkpoint changes must create a new one.

### 16.6 Catalogue UI

- Built-in and local/published tabs or filters.
- Paginated/scrollable course cards instead of a fixed row of dots.
- Loading, unavailable, incompatible and invalid states.
- Package size/origin and creator details.
- Delete local download without deleting online publication.
- Do not include user courses in the fixed Grand Prix sequence until playlist support is designed.

---

## 17. Testing strategy

### 17.1 Course-format tests

- Valid/invalid schema fixtures for every field and limit.
- Migration fixtures from every supported minor/major version.
- Malicious package corpus: traversal, ZIP bomb, corrupt image, wrong hashes and extreme numeric input.
- Round-trip source → package → source tests.

### 17.2 Compiler tests

- Golden sampled routes and surface hashes.
- Stamp-order tests for road, water, islands, ice and boost.
- Start-grid placement tests.
- Checkpoint/gate generation tests.
- Deterministic output across repeated runs and both applications.
- Boundary sizes and performance budgets.
- Geometry property tests with randomly generated valid/invalid loops.

### 17.3 Designer tests

- Reducer/document-model unit tests.
- Undo/redo invariants for every command.
- Piece snap, transform and loop closure tests.
- Asset import validation.
- IndexedDB recovery and migration.
- Keyboard and accessibility tests.
- Browser end-to-end flows: create, validate, test, export, reopen and submit.

### 17.4 Game integration tests

- Existing six built-in courses produce unchanged behavior or explicitly approved new golden results.
- Import a valid reference custom course and complete AI/player laps.
- Reject incompatible or malicious packages cleanly.
- Stable time-trial identity across catalogue reorder.
- Missing custom assets do not crash a race.
- WebGL and software renderer coverage.
- 1024 and 1536 worlds on representative devices.

### 17.5 Reference courses

Maintain fixtures for:

- Simple oval.
- Tight technical loop.
- Water/void course.
- Ice and boost course.
- Moo Moo-style widened plaza with three isolated islands and one merged island.
- Worst-allowed asset count.
- Intentionally invalid course for every validator message.
- Later: a two-branch route graph with both legal paths.

---

## 18. Delivery phases

Estimates assume one experienced engineer working primarily on the feature, with design/QA support available. They are planning ranges, not commitments.

### Phase 0 — Architecture spike (1–2 weeks)

**Work**

- Freeze representative built-in course fixtures.
- Prototype a pure course compiler from a JSON object.
- Reproduce one existing track's sampled route and surface map.
- Measure compile time, memory and WebGL limits at 1024/1536/2048.
- Prove a separate page can preview and export a package.

**Exit criteria**

- Written benchmark report.
- No unresolved blocker to a standalone app.
- Decision on shared compiler versus golden-compatible implementations.

### Phase 1 — Versioned course format (1–2 weeks)

**Work**

- Write specification and JSON Schemas.
- Define IDs, versioning, source/compiled distinction and surface priority.
- Define asset descriptors and package layout.
- Build validator library and fixtures.

**Exit criteria**

- Valid Moo Moo-style fixture passes.
- Invalid/malicious fixtures fail with stable error codes.
- Format package can be used without importing the game.

### Phase 2 — Game compatibility seam (2–3 weeks)

**Work**

- Refactor `Track` construction to accept definitions.
- Add built-in `CourseSource` adapter.
- Seed course procedural generation.
- Move scenery dimensions into descriptors.
- Preserve existing course behavior and tests.

**Exit criteria**

- All current tests pass.
- Built-in courses load through the new seam.
- Numeric-index compatibility is isolated and marked for later removal.

### Phase 3 — Standalone editor foundation (2–3 weeks)

**Work**

- Create independent app/build/test setup.
- Implement document model, commands, undo/redo and selection.
- Implement pan/zoom canvas, layers and properties.
- Add IndexedDB drafts and recovery.

**Exit criteria**

- User can create, save, reopen and edit a basic document.
- Every edit is undoable/redone correctly.
- No editor dependency appears in the main-game build.

### Phase 4 — Route pieces and spline editing (3–4 weeks)

**Work**

- Implement initial piece library and endpoint snapping.
- Compile pieces into a closed route.
- Add direct node/handle editing, width controls and overlays.
- Implement closure assistance and geometry diagnostics.

**Exit criteria**

- A user can assemble and close a complete course without typing coordinates.
- Compiled centreline and road envelope match the preview.
- Invalid tight/overlapping geometry is clearly identified.

### Phase 5 — Surfaces, roundabouts and gameplay objects (2–3 weeks)

**Work**

- Add shape tools and deterministic priority/layer model.
- Add widened areas, ellipses, polygon islands and merged islands.
- Add start, gate, item, boost, ice, water and void components.
- Add physics/debug views.

**Exit criteria**

- Reference multi-island roundabout fixture can be recreated through the GUI.
- Visual and physics cut-outs align exactly.
- Grid, gates and items validate on road.

### Phase 6 — 2D asset library and import (2–3 weeks)

**Work**

- Build asset catalogue and palette.
- Convert/register existing trackside art.
- Add placement/scatter tools.
- Add PNG/WebP import wizard, optimisation and budgets.
- Update preview renderer to consume descriptors.

**Exit criteria**

- Built-in and custom trees render with correct anchor, size and shadow.
- Imported active/malformed/oversized content is rejected.
- Package contains no unresolved asset references.

### Phase 7 — Exact preview, test drive and certification (3–4 weeks)

**Work**

- Add Mode-7 chase preview and minimal drive harness.
- Add surface/gate/AI/recovery overlays.
- Implement automated AI lap certification and reports.
- Add performance profiling and minimap generation.

**Exit criteria**

- Representative karts/AI complete certified courses.
- Designer and game compiler golden outputs agree.
- Creator can locate every blocking validation issue from the GUI.

### Phase 8 — Local export and game import (2–3 weeks)

**Work**

- Build/read `.tkcourse` packages.
- Add certified export and round-trip import.
- Add isolated game-side local import and IndexedDB catalogue.
- Update course selection and record identity.

**Exit criteria**

- End-to-end: create → export → import in game → select → complete race.
- Tampered packages are rejected.
- Built-in course and save behavior remains intact.

### Phase 9 — Online submission and publishing (4–7 weeks)

**Work**

- Add authentication, intake API, object storage and worker validation.
- Add creator submission/status GUI.
- Add reviewer tools and moderation audit trail.
- Add published course catalogue, caching and rollback.

**Exit criteria**

- End-to-end: submit → independent validation → review → publish → game download.
- Published revisions are immutable and recoverable.
- Abuse, removal and compatibility procedures are documented and exercised.

### Phase 10 — True alternate routes (optional, 4–7+ weeks)

**Work**

- Route graph, gate graph, progress mapping, AI branches and route-aware recovery.
- Branch-aware minimap, wrong-way logic and ghost format.
- Editor graph tools and certification tests.

**Exit criteria**

- Every declared route completes a valid lap.
- AI can select and complete branches.
- Illegal cuts cannot satisfy the gate graph.

### Overall sizing

- **Local/offline production-quality designer through Phase 8:** approximately 18–27 engineer-weeks.
- **Online public submission through Phase 9:** approximately 22–34 engineer-weeks total.
- **True alternate routes:** additional 4–7+ engineer-weeks.

A narrower MVP—route pieces, built-in scenery, local save/export and manual game import—could be demonstrated sooner, but it should not be presented as safe public publishing.

---

## 19. Milestone acceptance journeys

### Milestone A — Basic creator

1. Start a new 1024 pasture course.
2. Join pieces into a closed route.
3. Add start line, four checkpoint gates and item rows.
4. Resolve road-width and grid warnings.
5. Save, close and reopen the draft without loss.

### Milestone B — Detailed creator

1. Create a widened lower road section.
2. Add three isolated green islands and one island merged with outside grass.
3. Place built-in trees and import one transparent tree image.
4. Inspect exact physics and chase-camera previews.
5. Complete a manual lap and pass three AI profiles.

### Milestone C — Local game handoff

1. Click Export to Game.
2. Select the package in the game's Import Course dialog.
3. See a validated local-course card.
4. Race three laps in VS and Time Trial.
5. Preserve the time-trial record after restarting/reordering the catalogue.

### Milestone D — Public submission

1. Click Submit to Game.
2. Review package, rights declaration and automated report.
3. Receive a submission ID.
4. Address a reviewer-requested change as a new revision.
5. Publish and download that immutable revision from the game catalogue.

---

## 20. Risks and mitigations

| Risk | Consequence | Mitigation |
|---|---|---|
| Preview differs from game | Creators cannot trust the designer | Pure shared compiler or golden output hashes; exact test harness |
| Arbitrary large worlds/assets | Crashes, stalls or GPU failures | Fixed presets, decode budgets, workers and profiling gates |
| Parallel route geometry confuses AI | Stuck racers and invalid laps | One canonical route in release one; explicit warnings; graph phase later |
| Random visuals change each load | Unstable previews and hashes | Seeded PRNG and/or baked placements |
| Hard-coded theme logic expands indefinitely | Every theme needs game edits | Data-driven preset registry and constrained renderer parameters |
| Uploaded files contain attacks | Client/server compromise | Data-only packages, strict parsers, re-encoding, isolation and limits |
| Course index changes records | Lost/misattributed ghosts | Stable course IDs and physics hashes |
| Editor is placed inside game | Coupled releases and regressions | Independent app/build/deployment; narrow package boundary |
| Public art violates rights/policy | Legal/community harm | Attribution declaration, moderation, reports and takedown workflow |
| Large scope delays useful output | No usable designer for months | Deliver local MVP in vertical slices before online service |

---

## 21. Decisions required before implementation

1. Will the first release be local/offline only, or must public online submission ship immediately?
2. Should the Course Designer be a separate repository from day one, or a separately built top-level workspace package during development?
3. Are imported custom images allowed in the first release, or only approved built-in assets?
4. Which world-size presets and target devices must be supported?
5. Is one canonical racing line acceptable initially for roundabouts/widened roads?
6. Who reviews public course names, previews and uploaded assets?
7. Should cosmetic revisions preserve records when their physics hash is unchanged?
8. Is course music limited to approved game catalogue tracks?

Recommended defaults are: local/offline first; separate repository or independent workspace package; PNG/WebP import allowed locally but reviewed for public publishing; 1024/1536 worlds; one canonical line in release one; approved music catalogue only; physics-hash-based record preservation.

---

## 22. Definition of done

The capability is complete when all of the following are true:

- The designer is built, tested and deployed independently from Turbo Kart GP.
- A non-technical user can assemble a complete course from pieces through the GUI.
- Direct spline, width, surface and multi-island roundabout editing are available.
- Built-in and valid imported 2D assets can be placed with correct scale/anchor/shadow.
- Undo/redo and crash-safe local drafts are reliable.
- Top-down, surface, minimap and chase-camera previews agree with the game.
- Manual and automated test drives certify gates, AI, recovery and performance.
- Export creates a deterministic, versioned, data-only `.tkcourse` package.
- The game imports the package through an isolated adapter and never executes it.
- Local courses are selectable in VS Race and Time Trial with stable records.
- The GUI submission path reports validation/review/publication state.
- Published revisions are independently validated, moderated, immutable and recoverable.
- Existing built-in races, graphics, controller behavior and saves pass regression tests.
- Invalid, malicious, excessive or unsupported packages fail safely with useful messages.

---

## 23. Recommended first implementation slice

Begin with one vertical slice rather than building every editor panel in isolation:

1. Define `course-format` version 1 for a closed route, one road width, colours, gates and built-in scenery references.
2. Extract or reproduce a deterministic pure compiler for sampled line, surface grid and starting grid.
3. Refactor the game to load one built-in course through that definition-based seam.
4. Build a separate designer page with pan/zoom, five route pieces, loop closure and surface preview.
5. Export a `.tkcourse` and import it into a local custom-course list in the game.
6. Prove one three-lap player/AI race end to end.

That slice resolves the highest architectural risks—format compatibility, separation, deterministic compilation and game intake—before investing in the full asset library, advanced geometry and online publishing.

---

## 24. Implemented local capability

The local/offline Course Designer described by this plan is now implemented as a separate application in `course-designer/`, with its data contract and storage boundary in `course-format/`.

Implemented capabilities include:

- Closed route creation and direct node dragging.
- Insertion of straight, gentle-turn, hairpin and S-bend pieces.
- Road-width and world-size controls.
- Widened polygon road plazas.
- Ellipse and editable polygon green islands, including merged islands.
- Water, fractional item rows, boost pads, ice patches and ordered checkpoints.
- Built-in billboard scenery and constrained PNG/WebP imports.
- Placement selection, dragging, numerical positioning/scaling and deletion.
- Canvas pan/zoom, grid, physics view, selection properties and course statistics.
- Command-history undo/redo and automatic drafts.
- IndexedDB storage with a local-storage fallback.
- Structural, bounds, curvature, self-intersection, checkpoint, asset and canonical-line obstruction validation.
- Portable versioned `.tkcourse` JSON export/import.
- **Submit to Game** local catalogue handoff and **Test drive** direct launch.
- Main-game **IMPORT COURSE** and **COURSE DESIGNER** GUI entries.
- Stable custom-course identities for Time Trial records.
- Runtime compilation of custom road areas, road islands, surface areas and billboard assets.
- Deterministic custom-course visual compilation from the stored seed.
- Automated package, storage, surface, asset and three-lap race integration tests.

The online public intake/moderation service in Phase 9 remains an optional deployment feature rather than a requirement for the local GUI handoff requested here. It requires hosting, authentication, object storage and a moderation owner; the versioned package boundary is ready for that service without coupling it to either application.
