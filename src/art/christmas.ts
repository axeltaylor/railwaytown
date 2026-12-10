import { Group, Shape, SphereGeometry, type Material } from 'three';
import { block, mesh, place, profiled, turned } from './geometry';
import type { Palette } from './materials';

// Every color is a named group of solid shapes. The shapes intersect the
// neighboring body so the ordinary STL export can fuse them into one toy.
function region(toy: Group, name: string) {
  const part = new Group();
  part.name = name;
  toy.add(part);
  return part;
}

function ball(radius: number, material: Material) {
  return mesh(new SphereGeometry(radius, 24, 16), material);
}

export function buildChristmasTree(palette: Palette) {
  const toy = new Group();
  toy.name = 'Christmas tree';
  const green = region(toy, 'Evergreen boughs');
  const snow = region(toy, 'Snow');
  const red = region(toy, 'Red ornaments');
  const gold = region(toy, 'Golden ornaments and star');

  green.add(
    turned(
      [
        [0, 3],
        [6, 3],
        [8, 7],
        [15, 9],
        [19.5, 12],
        [21, 15],
        [20.8, 19],
        [19, 23],
        [17, 28],
        [13.5, 33],
        [7, 37],
        [0, 38],
      ],
      palette.christmasGreen,
      48,
    ),
    turned(
      [
        [0, 25],
        [8, 25],
        [13, 27],
        [16.8, 30],
        [17.8, 33],
        [17, 37],
        [15, 41],
        [12, 47],
        [6, 52],
        [0, 54],
      ],
      palette.christmasGreen,
      48,
    ),
    turned(
      [
        [0, 42],
        [6, 42],
        [10.5, 44],
        [13, 47],
        [12.6, 50],
        [10.5, 54],
        [8, 58],
        [4, 63],
        [1.4, 66.5],
        [0, 67.2],
      ],
      palette.christmasGreen,
      40,
    ),
  );
  snow.add(
    turned(
      [
        [0, 0],
        [14, 0],
        [16, 0.7],
        [16.5, 2.2],
        [15.5, 3.8],
        [11, 5],
        [0, 5],
      ],
      palette.snow,
      48,
    ),
    turned(
      [
        [0, 14],
        [20.5, 14],
        [21.5, 15.3],
        [21.7, 17],
        [20.8, 18.5],
        [19, 19],
        [0, 19],
      ],
      palette.snow,
      48,
    ),
    turned(
      [
        [0, 31],
        [17.3, 31],
        [18.3, 32.5],
        [18.2, 34.1],
        [17.2, 35.8],
        [0, 36],
      ],
      palette.snow,
      48,
    ),
    turned(
      [
        [0, 46],
        [12.4, 46],
        [13.5, 47.5],
        [13.2, 49],
        [12.3, 50.5],
        [0, 51],
      ],
      palette.snow,
      40,
    ),
  );
  for (const [height, radius, count, shift] of [
    [22, 18.6, 7, 0.15],
    [39, 15.2, 6, 0.55],
    [55, 9.7, 4, 0.25],
  ]) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + shift;
      const leaf = i % 3 === 1 ? gold : red;
      const material = leaf === gold ? palette.gold : palette.red;
      place(leaf, ball(2.65, material), Math.cos(angle) * radius, height, Math.sin(angle) * radius);
    }
  }

  const star = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 8 : 3.8;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    if (i === 0) star.moveTo(x, y);
    else star.lineTo(x, y);
  }
  star.closePath();
  place(gold, profiled(star, 5.2, 0.65, palette.gold), 0, 67.5, 0);
  // A grand village centerpiece, more than twice the ordinary tree's height.
  toy.scale.setScalar(1.65);
  return toy;
}

export function buildChristmasPresents(palette: Palette) {
  const toy = new Group();
  toy.name = 'Christmas presents';
  const snow = region(toy, 'Snow base');
  const red = region(toy, 'Red parcels');
  const green = region(toy, 'Green parcels');
  const ribbon = region(toy, 'Gold ribbons');
  place(snow, block(48, 4, 34, 1.5, palette.snow), 0, 2, 0);

  function parcel(
    x: number,
    bottom: number,
    z: number,
    w: number,
    h: number,
    d: number,
    isRed: boolean,
  ) {
    const y = bottom + h / 2;
    const top = bottom + h;
    const material = isRed ? palette.red : palette.christmasGreen;
    place(isRed ? red : green, block(w, h, d, 1.6, material), x, y, z);
    const tape = 3.7;
    for (const side of [-1, 1]) {
      place(ribbon, block(tape, h - 1.5, 1.8, 0.4, palette.gold), x, y, z + side * (d / 2 - 0.2));
      place(ribbon, block(1.8, h - 1.5, tape, 0.4, palette.gold), x + side * (w / 2 - 0.2), y, z);
    }
    place(ribbon, block(w - 0.5, 1.8, tape, 0.4, palette.gold), x, top + 0.25, z);
    place(ribbon, block(tape, 1.8, d - 0.5, 0.4, palette.gold), x, top + 0.3, z);
    for (const side of [-1, 1]) {
      const loop = place(ribbon, ball(2.2, palette.gold), x + side * 2.4, top + 1.6, z);
      loop.scale.set(1.6, 0.8, 1.05);
      loop.rotation.y = side * 0.33;
    }
  }
  parcel(-11, 3, 1, 20, 18, 23, true);
  parcel(10.5, 3, -2, 20, 13, 22, false);
  parcel(10.5, 15, -2, 13, 10.5, 14, true);
  return toy;
}

export function buildSnowman(palette: Palette) {
  const toy = new Group();
  toy.name = 'Snowman';
  const body = region(toy, 'Snow body');
  const scarf = region(toy, 'Red scarf');
  const hat = region(toy, 'Green hat and buttons');
  const nose = region(toy, 'Carrot nose');
  body.add(
    turned(
      [
        [0, 0],
        [9, 0],
        [12.4, 1.7],
        [14.9, 5.2],
        [16, 10.5],
        [15.7, 15.2],
        [14, 20.5],
        [11, 24.5],
        [10.5, 26],
        [11.8, 28],
        [12.6, 31.5],
        [12.5, 35.5],
        [11, 39.5],
        [7, 43],
        [0, 44.8],
      ],
      palette.snow,
      48,
    ),
  );
  scarf.add(
    turned(
      [
        [0, 23.2],
        [11.4, 23.2],
        [13, 24.2],
        [13.4, 26.2],
        [12.5, 28.6],
        [0, 28.6],
      ],
      palette.red,
      48,
    ),
  );
  place(scarf, block(6, 12, 3.6, 1.0, palette.red), 5.4, 20.5, 11.6).rotation.z = -0.14;
  hat.add(
    turned(
      [
        [0, 41.3],
        [12.4, 41.3],
        [13.6, 42.3],
        [13.6, 44.3],
        [12.7, 45],
        [8.6, 45],
        [8.6, 51.8],
        [7.8, 53.1],
        [0, 53.1],
      ],
      palette.christmasGreen,
      48,
    ),
  );
  for (const x of [-4.2, 4.2]) {
    place(hat, ball(1.9, palette.christmasGreen), x, 36.8, 10.1);
  }
  for (const y of [11, 17]) {
    place(hat, ball(2, palette.christmasGreen), 0, y, y === 11 ? 15.3 : 14.7);
  }
  const carrot = turned(
    [
      [0, 0],
      [3.1, 0],
      [3.15, 1],
      [2.5, 4.4],
      [0.9, 7.2],
      [0, 7.8],
    ],
    palette.gold,
    32,
  );
  place(nose, carrot, 0, 32.8, 10.6).rotation.x = Math.PI / 2;
  return toy;
}

export function buildGingerbreadCottage(palette: Palette) {
  const toy = new Group();
  toy.name = 'Gingerbread cottage';
  const biscuit = region(toy, 'Gingerbread walls');
  const icing = region(toy, 'White icing');
  const candy = region(toy, 'Red candy');
  const green = region(toy, 'Green windows');

  const house = new Shape();
  house.moveTo(-23, 1);
  house.lineTo(23, 1);
  house.lineTo(23, 28);
  house.lineTo(0, 43.5);
  house.lineTo(-23, 28);
  house.closePath();
  biscuit.add(profiled(house, 36, 1, palette.gingerbread));
  const roof = new Shape();
  roof.moveTo(-26, 28);
  roof.lineTo(0, 47);
  roof.lineTo(26, 28);
  roof.lineTo(24.4, 24.6);
  roof.lineTo(0, 40.9);
  roof.lineTo(-24.4, 24.6);
  roof.closePath();
  icing.add(profiled(roof, 40, 0.9, palette.snow));
  place(biscuit, block(8, 17, 8, 0.85, palette.gingerbread), 12, 42, -6);
  place(icing, block(10, 3.6, 10, 0.9, palette.snow), 12, 50.9, -6);

  function arch(half: number, bottom: number, spring: number, top: number) {
    const shape = new Shape();
    shape.moveTo(-half, bottom);
    shape.lineTo(half, bottom);
    shape.lineTo(half, spring);
    shape.quadraticCurveTo(half, top, 0, top);
    shape.quadraticCurveTo(-half, top, -half, spring);
    shape.closePath();
    return shape;
  }
  place(icing, profiled(arch(7.3, 1.8, 14.6, 21.8), 3, 0.65, palette.snow), 0, 0, 17.8);
  place(candy, profiled(arch(5.1, 2.7, 14.2, 19.6), 2.2, 0.55, palette.red), 0, 0, 19.2);

  function window(x: number, y: number, z: number, angle = 0) {
    const frame = place(icing, block(10, 10.5, 2.5, 1, palette.snow), x, y, z);
    const pane = place(
      green,
      block(6.7, 7.2, 2.2, 0.8, palette.christmasGreen),
      x + Math.sin(angle) * 1.1,
      y,
      z + Math.cos(angle) * 1.1,
    );
    frame.rotation.y = pane.rotation.y = angle;
  }
  for (const x of [-14.6, 14.6]) {
    window(x, 16.5, 18);
    window(x, 16.5, -18, Math.PI);
  }
  for (const side of [-1, 1]) {
    const angle = (side * Math.PI) / 2;
    window(side * 23.4, 16.5, -7.4, angle);
    window(side * 23.4, 16.5, 7.4, angle);
    window(0, 33.7, side * 17.8, side < 0 ? Math.PI : 0);
    for (const x of [-17, -9, 9, 17]) {
      // Candy buttons are embedded in the icing and biscuit, not loose beads.
      const y = 28.5 + (17 - Math.abs(x)) * 0.68;
      place(candy, ball(2.35, palette.red), x, y, side * 17.7);
    }
  }
  return toy;
}
