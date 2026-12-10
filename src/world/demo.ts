import { starterLayout } from './layout';

/** The homepage is a separate example railway; it never touches a save slot. */
export function demoLayout(christmas = false) {
  const town = starterLayout();
  town.segments.push({ kind: 'left', variant: 'meadow' });
  if (christmas) {
    town.engine = 'santa-sleigh';
    town.segments = town.segments.map((piece) => ({ ...piece, variant: 'christmas' }));
    town.scenery = [
      { kind: 'christmas-tree', x: 0, z: -24 },
      { kind: 'christmas-presents', x: 16, z: 41 },
      { kind: 'gingerbread-cottage', x: -93, z: 9 },
      { kind: 'christmas-station', x: 76, z: -163 },
      { kind: 'snowman', x: 91, z: 45, heading: -Math.PI / 8 },
      { kind: 'christmas-presents', x: -49, z: 53, heading: Math.PI / 8 },
    ];
  } else {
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
