import { starterLayout } from './layout';

/** The homepage is a separate example railway; it never touches a save slot. */
export function demoLayout(christmas = false) {
  const town = starterLayout(christmas);
  town.segments.push({ kind: 'left', variant: christmas ? 'christmas' : 'meadow' });
  if (!christmas) {
    town.scenery.push(
      { kind: 'pond', x: -72, z: 15 },
      { kind: 'water-tower', x: 118, z: -153 },
      { kind: 'tree', x: -169, z: -111 },
      { kind: 'tree', x: 157, z: 109 },
      { kind: 'tree', x: 183, z: 90 },
    );
  }
  return town;
}
