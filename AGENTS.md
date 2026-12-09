# Working on railwaytown

Railway Town is a local-first, browser-only wooden railway for young children. Start with the runnable playroom and its [README](README.md).

## Work locally

- Use Node 24, npm, and the committed lockfile. Run `npm ci` on a clean checkout and `npm run dev` for the live playroom.
- Use `npm run check` for the repository checks. Run `npm run test:browser` for interaction, export loading, rendering, storage, and responsive layout changes. Install Chromium with `npx playwright install chromium` on a new machine.
- Browser tests use a production build. The Vite development server also supports hot reload for visual iteration. Inspect both desktop and narrow portrait layouts when changing framing or controls.
- Keep generated build products and Playwright traces in their ignored output directories. Keep the lockfile with dependency changes.

## Where to make changes

- For track lengths, handedness, or heading math, start in `src/track/path.ts`. For connector and groove geometry, use `src/track/mesh.ts`. Use `src/track/relief.ts` for decorations that must appear in a print.
- For a toy's shape or material, use `src/art`. Register reusable recipes in `src/engine/catalog.ts`. Scene instances may share geometry and materials. Selection highlights must leave the catalog prototype intact.
- Keep saved data and simulation math in `src/world`. Keep WebGL and pointer interaction in `src/engine`. The HTML tray in `src/ui` calls typed actions.
- Use `src/print` for export changes. A print originates from an isolated local recipe. Preview meshes, selection effects, world offsets, lighting, and the floor belong to the scene.
- Saves use the key `railwaytown.playroom.v1` and a versioned layout. The playroom migrates saves from before the rename on the same origin. When a schema changes, add a migration or a documented recovery path and a regression fixture.

## Invariants worth testing

1. Model dimensions use millimeters. The playfield is X/Z, Y is up, and the local entry heads along +X. Increasing heading turns toward +Z. Converting that heading to a Three.js rotation around Y requires a negative sign.
2. Connectors meet at the exit/entry datum. The centerline, train travel, and exported piece agree for both turn directions. A decorative variant preserves its track length and usable wheel channels.
3. Printable geometry is a closed solid with consistent winding. Decorations survive a single-color export. Multi-mesh toys must fuse into one connected body. Run the existing manifold and binary STL tests on new recipes.
   New multicolor-ready toys should use a few named, solid color regions with physical boundaries rather than gradients or vertex colors. Wood grain and lighting are preview effects, not printable color regions.
4. Save edits and undo steps as layout data. Camera movement, animation frames, and opening a tray leave history untouched.
5. The initial screen gives the railway the space. Reveal extra controls after the child chooses a tool or taps a toy. Keep button names available to assistive technology even when the visible affordance is a picture.

## Definition of done

Check the change through a normal playroom entry point and run the relevant suites. For new physical geometry, distinguish measured dimensions and mesh checks from a real printer fit test. For a handoff, report the changed behavior, verification performed, and any unverified physical behavior.
