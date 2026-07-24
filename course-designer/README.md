# Turbo Kart GP Course Designer

The Course Designer is a standalone browser application. It is deliberately separate from the racing game and communicates with it only through validated, data-only course packages.

## Open it

For reliable shared IndexedDB storage, serve the repository over a local HTTP server and open:

```text
http://localhost:4173/course-designer/
```

For example, from the repository root:

```sh
python3 -m http.server 4173
```

The main game's **COURSE DESIGNER** menu entry opens the same application. Direct `file://` use may work for export/import, but browser storage rules for local files differ between browsers.

## Workflow

1. Start a new course or open a `.tkcourse` file.
2. Drag the white route nodes to shape the canonical racing line.
3. Select a node and insert straight, curved, hairpin or S-bend pieces into the following route segment.
4. Add road plazas, ellipse/polygon green islands, merged islands and water areas.
5. Select polygon islands to expose their editable vertices.
6. Place built-in 2D scenery, or import a transparent PNG/WebP and click the map to place it.
7. Configure item rows, boost pads and ice patches as fractions around the route.
8. Toggle the physics view and run validation.
9. Use **Test drive** to store the current certified revision and open it directly in the game's Time Trial runtime.
10. Use **Submit to Game** to add it to the local course catalogue, or **Export** to create a portable `.tkcourse` file.

The game can also import an exported course through **IMPORT COURSE** on its main menu.

## Controls

- Mouse wheel: zoom.
- Pan tool or middle-button drag: pan.
- Select tool: select and drag nodes, polygon vertices, area centres and scenery.
- Delete/Backspace while the canvas is focused: delete selection.
- Ctrl/Cmd+Z: undo.
- Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y: redo.
- Escape: clear selection and return to Select.

## Package and security boundary

- Format implementation: `../course-format/course-core.js`
- Browser storage abstraction: `../course-format/course-store.js`
- JSON Schema: `../course-format/course-v1.schema.json`
- Format notes: `../course-format/SPECIFICATION.md`

Version 1 packages are UTF-8 JSON with the `.tkcourse` extension. They can describe geometry, approved gameplay components and PNG/WebP billboard assets, but cannot contain executable JavaScript, HTML, SVG, shaders or remote asset URLs.

## Important route rule

Version 1 has one canonical closed racing line. Road plazas and multiple islands can create roundabout-like space and multiple visual driving lines, but lap progress, checkpoints, AI and recovery still use the canonical line. Validation blocks islands and hazards that cross it. True branching shortcut graphs remain a separate future feature.

## Tests

From the repository root:

```sh
node tests/course-designer.test.js
node tests/course-store.test.js
node tests/physics.test.js
node tests/race-smoke.test.js
node tests/graphics-smoke.test.js
```
