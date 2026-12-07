import { Group, SphereGeometry } from 'three';
import { block, mesh, place, turned } from './geometry';
import type { Palette } from './materials';

function pebble(material: Palette['wood'], x: number, y: number, z: number) {
  const shape = mesh(new SphereGeometry(1, 24, 16), material);
  shape.scale.set(x, y, z);
  return shape;
}

export function buildPond(palette: Palette) {
  const group = new Group();
  group.name = 'Duck pond';
  const base = turned(
    [
      [0, 0],
      [25, 0],
      [27, 0.8],
      [28, 2.4],
      [27, 4],
      [25, 4.5],
      [0, 4.5],
    ],
    palette.lightWood,
    48,
  );
  base.scale.z = 0.76;
  group.add(base);

  const water = turned(
    [
      [0, 3.8],
      [22.8, 3.8],
      [24.5, 4.35],
      [24, 5.2],
      [22.4, 5.65],
      [0, 5.65],
    ],
    palette.blue,
    48,
  );
  water.scale.z = 0.76;
  group.add(water);
  for (const [x, z, size, angle] of [
    [-8, -3, 1, -0.5],
    [10, 5, 0.72, 0.45],
  ]) {
    const duck = place(group, new Group(), x, 5.1, z);
    duck.scale.setScalar(size);
    duck.rotation.y = angle;
    place(duck, pebble(palette.gold, 6, 3.75, 4), 0, 2, 0);
    place(duck, pebble(palette.gold, 3, 3.2, 3), 3.3, 5.25, 0);
    place(duck, block(3.9, 1.8, 3.7, 0.65, palette.petal), 6.1, 5, 0);
    for (const side of [-1, 1]) {
      place(duck, pebble(palette.darkWood, 0.66, 0.68, 0.62), 4.45, 6.25, side * 2.48);
    }
  }
  return group;
}

export function buildPasture(palette: Palette) {
  const group = new Group();
  group.name = 'Sheep pasture';
  place(group, block(72, 4.5, 48, 1.4, palette.grass), 0, 2.25, 0);
  for (const x of [-31, -10, 10, 31]) {
    place(group, block(4.5, 10, 4.8, 0.95, palette.lightWood), x, 7.5, -19);
  }
  place(group, block(64, 3.6, 3.2, 0.7, palette.wood), 0, 8.2, -19);
  for (const x of [-31, 31]) {
    place(group, block(4.5, 10, 4.8, 0.95, palette.lightWood), x, 7.5, -1.5);
    place(group, block(3.2, 3.6, 20, 0.7, palette.wood), x, 8.2, -10);
  }

  for (const [x, z, angle] of [
    [-15, 5, -0.55],
    [8, -3, 0.5],
  ]) {
    const sheep = place(group, new Group(), x, 0, z);
    sheep.rotation.y = angle;
    for (const px of [-4, 4]) {
      for (const pz of [-3.5, 3.5]) {
        place(sheep, block(3, 5, 3.5, 0.7, palette.darkWood), px, 6, pz);
      }
    }
    place(sheep, pebble(palette.snow, 8, 5.9, 6.3), 0, 10, 0);
    place(sheep, pebble(palette.snow, 5.4, 4, 6.55), -2, 12.2, 0);
    place(sheep, pebble(palette.stationInterior, 4, 4.1, 3.4), 7.3, 11.6, 0);
    for (const side of [-1, 1]) {
      place(sheep, pebble(palette.stationInterior, 2.2, 1.4, 2.1), 6.7, 13.6, side * 2.7);
    }
  }
  return group;
}

export function buildWaterTower(palette: Palette) {
  const group = new Group();
  group.name = 'Water tower';
  place(group, block(39, 5, 38, 1.5, palette.wood), 0, 2.5, 0);
  for (const x of [-10.8, 10.8]) {
    for (const z of [-10, 10]) {
      place(group, block(5.2, 25, 5.8, 1.05, palette.lightWood), x, 15, z);
    }
  }
  for (const x of [-10.8, 10.8]) {
    place(group, block(4.3, 4.5, 24, 0.85, palette.wood), x, 13, 0);
  }

  group.add(
    turned(
      [
        [0, 25],
        [14.2, 25],
        [15.8, 27],
        [16.4, 34],
        [16.1, 46],
        [15.2, 49],
        [0, 49],
      ],
      palette.teal,
      40,
    ),
  );
  group.add(
    turned(
      [
        [0, 47.8],
        [16, 47.8],
        [17.6, 49.2],
        [17.4, 51],
        [14, 53.1],
        [6.8, 56.9],
        [2.4, 58.2],
        [0, 58.3],
      ],
      palette.lightWood,
      40,
    ),
  );
  for (const y of [29, 43]) {
    place(
      group,
      turned(
        [
          [0, 0],
          [16.1, 0],
          [17.05, 0.7],
          [17.05, 2.15],
          [16.5, 2.8],
          [0, 2.8],
        ],
        palette.endGrain,
        40,
      ),
      0,
      y,
      0,
    );
  }
  place(group, block(6.5, 5.2, 9.5, 1.1, palette.endGrain), 0, 34.8, 17.4);
  place(group, block(5.4, 8.5, 4.8, 1, palette.lightWood), 0, 32, 20.25);
  return group;
}
