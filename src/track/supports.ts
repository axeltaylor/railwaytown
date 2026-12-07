import { Shape, type Group } from 'three';
import { place, profiled } from '../art/geometry';
import { DECK_HEIGHT, trackLength, type DeckKind } from './path';
import { HILL_DEPTH, HILL_PORTAL_DEPTH, PORTAL_HALF_WIDTH } from './dimensions';
import type { TrackMaterials } from './mesh';

export function addBridgeSupport(group: Group, kind: DeckKind, materials: TrackMaterials) {
  const hill = kind === 'hill-bridge';
  const middle = trackLength(kind) / 2;
  // Extrude the opening through the whole support along the lower line.
  function arch() {
    const outer = hill ? 63 : 50;
    const inner = PORTAL_HALF_WIDTH + 4;
    const shape = new Shape();
    shape.moveTo(-outer, 1);
    if (hill) shape.bezierCurveTo(-outer + 7, 18, -outer + 6, 62, -33, DECK_HEIGHT + 1);
    else shape.lineTo(-outer, DECK_HEIGHT + 1);
    shape.lineTo(hill ? 33 : outer, DECK_HEIGHT + 1);
    if (hill) shape.bezierCurveTo(outer - 6, 62, outer - 7, 18, outer, 1);
    else shape.lineTo(outer, 1);
    shape.lineTo(inner, 1);
    shape.lineTo(inner, 48);
    shape.bezierCurveTo(inner, 67, -inner, 67, -inner, 48);
    shape.lineTo(-inner, 1);
    shape.closePath();
    return shape;
  }
  const depth = hill ? HILL_DEPTH : 34;
  place(group, profiled(arch(), depth, 1, hill ? materials.leaf : materials.wood), middle, 0, 0);
  if (hill) {
    // A stone lip stands proud of each grassy face, including in single-color prints.
    for (const side of [-1, 1]) {
      const lip = new Shape();
      const inner = PORTAL_HALF_WIDTH + 1;
      lip.moveTo(-inner - 5, 1);
      lip.lineTo(-inner - 5, 48);
      lip.bezierCurveTo(-inner - 5, 71, inner + 5, 71, inner + 5, 48);
      lip.lineTo(inner + 5, 1);
      lip.lineTo(inner, 1);
      lip.lineTo(inner, 48);
      lip.bezierCurveTo(inner, 65, -inner, 65, -inner, 48);
      lip.lineTo(-inner, 1);
      lip.closePath();
      place(
        group,
        profiled(lip, HILL_PORTAL_DEPTH, 0.8, materials.stone),
        middle,
        0.4,
        (side * depth) / 2,
      );
    }
  }
}
