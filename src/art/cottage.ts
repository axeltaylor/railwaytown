import { Group, Shape } from 'three';
import { block, place, profiled } from './geometry';
import type { Palette } from './materials';

export function buildCottage(palette: Palette) {
  const cottage = new Group();
  cottage.name = 'Village cottage';

  // Keep the four color regions explicit. Their solids overlap slightly so the
  // existing single-color exporter can fuse them into one connected toy.
  const region = (name: string) => {
    const part = new Group();
    part.name = name;
    cottage.add(part);
    return part;
  };
  const walls = region('Cream walls');
  const roof = region('Red roof');
  const door = region('Brown door');
  const windows = region('Blue windows');

  const house = new Shape();
  house.moveTo(-23, 1);
  house.lineTo(23, 1);
  house.lineTo(23, 28);
  house.lineTo(0, 43.5);
  house.lineTo(-23, 28);
  house.closePath();
  walls.add(profiled(house, 36, 1, palette.snow));

  const gable = new Shape();
  gable.moveTo(-26, 28);
  gable.lineTo(0, 47);
  gable.lineTo(26, 28);
  gable.lineTo(24.5, 25.5);
  gable.lineTo(0, 41.5);
  gable.lineTo(-24.5, 25.5);
  gable.closePath();
  roof.add(profiled(gable, 40, 0.8, palette.roof));

  place(walls, block(7.6, 17, 7.6, 0.9, palette.snow), 12, 42, -6);
  place(roof, block(9.8, 2.8, 9.8, 0.8, palette.roof), 12, 50.8, -6);

  const entrance = new Shape();
  entrance.moveTo(-5.8, 2);
  entrance.lineTo(5.8, 2);
  entrance.lineTo(5.8, 14.5);
  entrance.quadraticCurveTo(5.8, 20.3, 0, 20.3);
  entrance.quadraticCurveTo(-5.8, 20.3, -5.8, 14.5);
  entrance.closePath();
  place(door, profiled(entrance, 2.6, 0.65, palette.darkWood), 0, 0, 18);
  place(door, block(2.8, 2.8, 1.7, 0.6, palette.darkWood), 3.2, 10, 19.1);

  // Two broad panes leave a cream mullion between them without tiny loose bits.
  function window(x: number, y: number, z: number, angle = 0) {
    const frame = place(windows, new Group(), x, y, z);
    frame.rotation.y = angle;
    for (const px of [-2.7, 2.7]) {
      place(frame, block(4.2, 10, 2.4, 0.75, palette.blue), px, 0, 0);
    }
  }
  for (const x of [-14.5, 14.5]) {
    window(x, 17, 18);
    window(x, 17, -18, Math.PI);
  }
  for (const side of [-1, 1]) {
    window(side * 24, 17, -7.5, (side * Math.PI) / 2);
    window(side * 24, 17, 7.5, (side * Math.PI) / 2);
    place(windows, block(9, 7.5, 2.4, 1.5, palette.blue), 0, 34.5, side * 18);
  }
  return cottage;
}
