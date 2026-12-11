# How the engine fits together

| Directory                   | Responsibility                                                                                                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| [src/world](../src/world)   | Serializable layout, save validation and undo, placement rules, route measurement, and distance-based sampling.     |
| [src/track](../src/track)   | Parametric dimensions, connector outlines, centerlines, wheel channels, and sculpted variant recipes.               |
| [src/art](../src/art)       | Turned, beveled, and extruded toy solids, procedural wood grain, painted materials, and the play surface.           |
| [src/engine](../src/engine) | Catalog of reusable local models, thumbnail rendering, camera and picking, input coordination, and frame updates.   |
| [src/ui](../src/ui)         | Accessible HTML controls over the WebGL canvas. The interface emits actions and reflects selection and train state. |
| [src/print](../src/print)   | Binary STL generation. Multi-part toys are fused with a lazily loaded Manifold WASM module.                         |
| [tests](../tests)           | Desktop and phone browser tests against the production build.                                                       |

The saved layout holds piece recipes and scenery positions. Scenery can store an optional `heading` in radians. Version 1 saves without a scenery heading load at the original angle. An optional `tracks` list stores the start pose and pieces of each additional line. Straight pieces can now store an optional `feature`, and optional `train` records an ordered list of individually identified wagons, colors, payloads and the milk churn's location. Old version 1 snapshots with `freight` or no carriage data are read through the compatibility adapter in `src/world/train.ts`; a modular-train edit writes `train` without altering previous undo snapshots. The milk churn keeps its unique location, even when the old coach hid it. Bus trips are part of the live scene. A route derives each track's world pose by chaining its entrance to the previous exit. The train samples that same centerline by distance, including one sample per axle for cornering. All train placement and crossing clearance use the active train footprint, including the last wagon; on a shorter line, overflow wagons remain in the saved list but are parked in the builder. Speed, direction, audio and wheel animation are session state, not undoable town edits. The catalog supplies the same local geometry to the renderer, the tray, and the exporter. A local mesh stays in millimeters regardless of its placement or camera zoom.

Version 1 saves store in-place ramps and raised bends as track recipes. Older five-piece hills load directly and flatten together when you lower their deck. To take a town back to a build from before in-place hills, flatten its converted hills or undo their creation before opening the town in the older build.

The loop helper runs in a local Web Worker and searches in increasing order of piece count. It considers up to 40 new pieces and 6,000 candidate placements per request. A search that reaches its limit leaves the railway available for manual building.

## Extend a piece

To add a track theme, add its identifier to `TRACK_VARIANTS` in [path.ts](../src/track/path.ts), define the raised profile in [relief.ts](../src/track/relief.ts), and give it a display name in the tray. Thumbnails, persistence validation, and the full track geometry test matrix use the shared list. Keep the entrance, exit, and wheel clearance identical across variants.

To add a scenery toy, define its local solid in [src/art](../src/art), register it in [catalog.ts](../src/engine/catalog.ts), and expose its kind in the layout, save validator, thumbnail list, and scenery tray. Exercise the real model in the STL tests. The station is an example of a printable assembly built from multiple intersecting solids.

## Print dimensions

One scene unit is one millimeter. The current track is 40 mm wide and 10 mm tall. A straight advances the railway by 140 mm, and each quarter-turn has a 110 mm centerline radius. The male connector extends past the nominal running length. The socket has 0.4 mm of radial head clearance. Mesh and export tests cover the geometry. A physical fit test with a printer and an existing wooden set is still needed. Both bridge decks raise the running surface by 68 mm. Each 200 mm ramp and the 140 mm deck exports as a separate base-down STL. Existing flat saves load at their original height. The locomotive and all wagons export as solid toy shapes with fixed wheels, preserving the 23 mm wheel gauge. Browser animation and flexible drawbars do not enter the STL. Functional moving wheels and physical couplings require separate mechanical design and printer fit tests.
