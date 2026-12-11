import * as THREE from 'three';
import { block, mesh, place, profiled, roundedRect, turned } from './geometry';
import type { Palette } from './materials';
import type { WagonColor, WagonKind } from '../world/train';

const wheelGauge = 11.5;
const wheelRadius = 9;

const wheelProfile = [
  [0, -2.35],
  [5.45, -2.35],
  [5.75, -2.24],
  [6.8, -1.65],
  [8, -0.99],
  [8.78, -0.83],
  [wheelRadius, -0.62],
  [wheelRadius, 0.61],
  [8.78, 0.82],
  [8, 1.05],
  [6.8, 1.64],
  [5.75, 2.23],
  [5.45, 2.35],
  [0, 2.35],
];

function addWheels(group: THREE.Group, palette: Palette, positions: number[], rolling = true) {
  const wheel = turned(wheelProfile, palette.wood, 32);
  const hub = turned(
    [
      [0, -0.35],
      [2.05, -0.35],
      [2.25, -0.18],
      [2.25, 0.1],
      [1.95, 0.38],
      [0, 0.38],
    ],
    palette.endGrain,
    20,
  );

  for (const x of positions) {
    for (const side of [-1, 1]) {
      const axle = place(group, new THREE.Group(), x, wheelRadius, side * wheelGauge);
      axle.name = 'rolling wheel';
      place(axle, wheel.clone(), 0, 0, 0).rotation.x = (side * Math.PI) / 2;
      place(axle, hub.clone(), 0, 0, side * 2.35).rotation.x = (side * Math.PI) / 2;
      // A small solid dowel makes wheel rotation visible without changing the running surface.
      if (rolling) place(axle, block(2.2, 2.2, 0.8, 0.35, palette.endGrain), 4.2, 0, side * 2.35);
    }
  }
}

function addCoupler(group: THREE.Group, palette: Palette, x: number, y: number) {
  const pin = turned(
    [
      [0, -2.8],
      [2.4, -2.8],
      [2.4, 2.8],
      [0, 2.8],
    ],
    palette.endGrain,
    16,
  );
  place(group, pin, x - Math.sign(x) * 2.5, y, 0).rotation.z = Math.PI / 2;
  place(group, mesh(new THREE.SphereGeometry(3.55, 20, 12), palette.lightWood), x, y, 0);
}

function cabShell(material: THREE.Material) {
  const shape = new THREE.Shape();
  roundedRect(shape, -10.8, -11.2, 21.6, 22.4, 1.6);
  const window = new THREE.Path();
  roundedRect(window, -4.8, -1.45, 9.6, 9.1, 1.7);
  shape.holes.push(window);
  return profiled(shape, 22, 0.82, material);
}

function cabRoof(material: THREE.Material) {
  const shape = new THREE.Shape();
  shape.moveTo(-11.5, -0.8);
  shape.quadraticCurveTo(-11.5, 1.3, -9.5, 1.7);
  shape.quadraticCurveTo(0, 3.9, 9.3, 1.7);
  shape.quadraticCurveTo(11.5, 1.2, 11.5, -0.8);
  shape.lineTo(11.5, -1.75);
  shape.lineTo(-11.5, -1.75);
  shape.closePath();
  const roof = profiled(shape, 25.8, 0.9, material);
  roof.rotation.y = Math.PI / 2;
  return roof;
}

export function buildEngine(palette: Palette) {
  const group = new THREE.Group();
  group.name = 'Red wooden locomotive';

  const chassis = new THREE.Shape();
  chassis.moveTo(-26.8, 6);
  chassis.lineTo(22.8, 6);
  chassis.quadraticCurveTo(26, 6.2, 28.6, 9.3);
  chassis.lineTo(26.9, 14.5);
  chassis.quadraticCurveTo(26.4, 15.7, 24.9, 15.7);
  chassis.lineTo(-26.8, 15.7);
  chassis.quadraticCurveTo(-28, 15.7, -28, 14.2);
  chassis.lineTo(-28, 7.4);
  chassis.quadraticCurveTo(-28, 6, -26.8, 6);
  chassis.closePath();
  group.add(profiled(chassis, 23.8, 1.1, palette.red));
  place(group, cabShell(palette.red), -15.8, 26.4, 0);
  place(group, block(10.2, 10.1, 4.2, 0.8, palette.redShadow), -15.8, 29.5, 0);
  place(group, cabRoof(palette.roof), -15.8, 38.6, 0);

  const boiler = turned(
    [
      [0, -17.3],
      [8.2, -17.3],
      [9.05, -16.9],
      [9.72, -15.7],
      [9.85, -14.55],
      [9.85, 14.7],
      [9.55, 15.9],
      [8.75, 16.55],
      [0, 16.55],
    ],
    palette.red,
    40,
  );
  place(group, boiler, 9.8, 24.4, 0).rotation.z = -Math.PI / 2;

  const face = turned(
    [
      [0, -0.8],
      [7.4, -0.8],
      [8.15, -0.4],
      [8.4, 0.2],
      [8.05, 1.15],
      [7.35, 1.62],
      [0, 1.8],
    ],
    palette.lightWood,
    36,
  );
  place(group, face, 26.25, 24.4, 0).rotation.z = -Math.PI / 2;
  const rim = turned(
    [
      [0, 0],
      [3.8, 0],
      [3.9, 0.25],
      [3.55, 0.52],
      [0, 0.52],
    ],
    palette.endGrain,
    28,
  );
  place(group, rim, 28, 24.4, 0).rotation.z = -Math.PI / 2;

  const stack = turned(
    [
      [0, 0],
      [2.45, 0],
      [2.75, 0.55],
      [2.75, 3.8],
      [3, 4.4],
      [4.1, 4.9],
      [4.58, 5.85],
      [4.55, 7.15],
      [3.95, 8.15],
      [2.8, 8.62],
      [0, 8.8],
    ],
    palette.lightWood,
  );
  place(group, stack, 15.5, 33.2, 0);

  addWheels(group, palette, [-17.2, 16.3]);
  for (const side of [-1, 1]) {
    const rod = place(group, block(36.2, 2.2, 1.1, 0.45, palette.lightWood), 3.75, 9, side * 13.9);
    rod.name = 'drive rod';
  }
  addCoupler(group, palette, -30.4, 10.9);
  return group;
}

export function buildCoach(palette: Palette) {
  const group = new THREE.Group();
  group.name = 'Honey wooden coach';

  place(group, block(47, 10, 22.4, 2.4, palette.darkWood), 0, 9.8, 0);
  const coachSide = new THREE.Shape();
  roundedRect(coachSide, -22.75, -9.4, 45.5, 18.8, 2.2);
  for (const center of [-12.7, 0, 12.7]) {
    const window = new THREE.Path();
    roundedRect(window, center - 4.4, -0.9, 8.8, 7.8, 1.65);
    coachSide.holes.push(window);
  }
  place(group, profiled(coachSide, 22.8, 0.85, palette.gold), 0, 23.4, 0);
  place(group, block(41, 12.1, 2.8, 1.35, palette.endGrain), 0, 24.5, 0);

  const roofShape = new THREE.Shape();
  roofShape.moveTo(-12.2, -1.75);
  roofShape.quadraticCurveTo(-12.5, 1.8, -10.65, 2.7);
  roofShape.quadraticCurveTo(0, 6.8, 10.65, 2.7);
  roofShape.quadraticCurveTo(12.5, 1.8, 12.2, -1.75);
  roofShape.closePath();
  place(group, profiled(roofShape, 49.8, 0.95, palette.lightWood), 0, 34.1, 0).rotation.y =
    Math.PI / 2;

  addWheels(group, palette, [-13.7, 13.7]);
  addCoupler(group, palette, -25.6, 10.7);
  addCoupler(group, palette, 25.6, 10.7);
  return group;
}

export function buildMilk(palette: Palette) {
  const group = new THREE.Group();
  group.name = 'Milk churn';
  group.add(
    turned(
      [
        [0, 0],
        [4.6, 0],
        [5.1, 0.7],
        [5.1, 8],
        [4.8, 8.8],
        [3.15, 10.1],
        [3.15, 11.6],
        [3.95, 11.85],
        [4.15, 12.5],
        [3.6, 13.2],
        [1.6, 13.7],
        [1.4, 14.8],
        [0, 15.1],
      ],
      palette.snow,
    ),
  );
  for (const z of [-3.35, 3.35]) {
    place(group, block(2.4, 2.4, 3.5, 0.7, palette.wood), 0, 10, z);
  }
  return group;
}

export function buildWagon(palette: Palette) {
  const group = new THREE.Group();
  group.name = 'Freight wagon';
  place(group, block(46, 10, 23.8, 2, palette.darkWood), 0, 9.8, 0);
  place(group, block(45, 4.8, 24.2, 1, palette.teal), 0, 15.3, 0);
  for (const side of [-1, 1]) {
    place(group, block(43, 7.8, 3.9, 0.95, palette.teal), 0, 19, side * 10);
    place(group, block(3.9, 9.2, 21.3, 0.95, palette.blue), side * 21, 19.2, 0);
    for (const x of [-14, 14]) {
      place(group, block(2.5, 6.7, 1.8, 0.5, palette.lightWood), x, 19.1, side * 11.65);
    }
  }
  addWheels(group, palette, [-13.7, 13.7]);
  addCoupler(group, palette, 25.6, 10.7);
  addCoupler(group, palette, -25.6, 10.7);
  return group;
}

export function buildLoadedWagon(palette: Palette) {
  const wagon = buildWagon(palette);
  wagon.name = 'Freight wagon with milk';
  place(wagon, buildMilk(palette), 0, 17.35, 0);
  return wagon;
}

export function buildBus(palette: Palette) {
  const group = new THREE.Group();
  group.name = 'Wooden bus';
  place(group, block(25, 4.5, 12.5, 1.1, palette.darkWood), 0, 5.55, 0);
  place(group, block(25.5, 9, 13.8, 1.65, palette.gold), 0, 10.1, 0);
  place(group, block(24, 3.3, 13.5, 1.05, palette.lightWood), -0.5, 14.9, 0);
  for (const side of [-1, 1]) {
    for (const x of [-8, -2.35, 3.3, 8.9]) {
      place(group, block(4.5, 3.6, 0.95, 0.3, palette.teal), x, 11.4, side * 6.68);
    }
  }
  place(group, block(1.05, 3.5, 9.2, 0.3, palette.teal), 12.4, 11.35, 0);
  const axles = place(group, new THREE.Group(), 0, 0, 0);
  axles.scale.setScalar(0.53);
  addWheels(axles, palette, [-15, 15], false);
  return group;
}

function wagonBase(palette: Palette, accent: THREE.Material) {
  const group = new THREE.Group();
  place(group, block(46, 10, 23.8, 2, palette.darkWood), 0, 9.8, 0);
  place(group, block(45, 4.8, 24, 1, accent), 0, 15.3, 0);
  addWheels(group, palette, [-13.7, 13.7]);
  addCoupler(group, palette, -25.6, 10.7);
  addCoupler(group, palette, 25.6, 10.7);
  return group;
}

function accentMaterial(palette: Palette, color: WagonColor, fallback: THREE.Material) {
  return color === 'natural'
    ? fallback
    : {
        red: palette.red,
        blue: palette.blue,
        green: palette.christmasGreen,
        gold: palette.gold,
      }[color];
}

/** The same isolated solid recipe supplies thumbnails, play instances and STL exports. */
export function buildTrainWagon(
  palette: Palette,
  kind: WagonKind,
  color: WagonColor = 'natural',
  loaded = false,
) {
  const accent = (fallback: THREE.Material) =>
    accentMaterial(palette, color, fallback) as Palette['gold'];
  if (kind === 'coach') {
    const group = buildCoach({ ...palette, gold: accent(palette.gold) });
    if (loaded) {
      for (const x of [-12.7, 0, 12.7]) {
        for (const z of [-4.8, 4.8]) {
          place(group, block(5.5, 6, 5, 0.8, palette.blue), x, 24, z);
          place(group, mesh(new THREE.SphereGeometry(3.1, 16, 12), palette.lightWood), x, 28, z);
        }
      }
    }
    return group;
  }
  if (kind === 'wagon') {
    const group = buildWagon({ ...palette, teal: accent(palette.teal) });
    if (loaded) place(group, buildMilk(palette), 0, 17.35, 0);
    return group;
  }
  const defaults = {
    'timber-wagon': palette.leaf,
    'gift-wagon': palette.red,
    'animal-wagon': palette.blue,
    'mail-wagon': palette.gold,
  };
  const group = wagonBase(palette, accent(defaults[kind]));
  group.name = kind;
  if (kind === 'timber-wagon') {
    for (const x of [-18, 18]) {
      for (const z of [-9.5, 9.5]) place(group, block(4, 12, 4.2, 0.8, palette.darkWood), x, 21, z);
      place(group, block(4, 4, 21, 0.7, palette.lightWood), x, 18, 0);
    }
    if (loaded) {
      // Fill the tiny enclosed void under the lower logs so the print is one solid.
      place(group, block(34, 1.8, 3, 0.3, palette.wood), 0, 17.7, 0);
      for (const [x, y, z, length] of [
        [-0.6, 20.5, -4.4, 39],
        [0.2, 20.7, 4.2, 40],
        [0.6, 27.8, 0.3, 37.6],
      ]) {
        const log = turned(
          [
            [0, -length / 2],
            [4.4, -length / 2],
            [5, -length / 2 + 0.8],
            [5, length / 2 - 0.8],
            [4.4, length / 2],
            [0, length / 2],
          ],
          palette.wood,
          24,
        );
        place(group, log, x, y, z).rotation.z = Math.PI / 2;
      }
    }
  } else if (kind === 'gift-wagon') {
    for (const side of [-1, 1]) {
      place(group, block(43, 6.5, 3.5, 0.8, accent(palette.red)), 0, 19, side * 10);
      place(group, block(3.5, 6.5, 21, 0.8, accent(palette.red)), side * 21, 19, 0);
    }
    if (loaded) {
      for (const [x, z, w, h, d, material] of [
        [-12, 1, 15, 11, 15, palette.christmasGreen],
        [5, -3, 14, 16, 13, palette.gold],
        [13, 5, 11, 8, 9, palette.blue],
      ] as const) {
        const y = 17.1 + h / 2;
        place(group, block(w, h, d, 0.9, material), x, y, z);
        place(group, block(2.5, h + 0.6, d + 0.5, 0.25, palette.lightWood), x, y, z);
        place(group, block(w + 0.5, h + 0.6, 2.5, 0.25, palette.lightWood), x, y, z);
      }
    }
  } else if (kind === 'animal-wagon') {
    for (const side of [-1, 1]) {
      for (const x of [-20, -7, 7, 20])
        place(group, block(3.4, 15, 3.5, 0.7, accent(palette.blue)), x, 23, side * 10);
      for (const y of [20, 28])
        place(group, block(42, 3.8, 3.4, 0.6, palette.lightWood), 0, y, side * 10);
      place(group, block(3.5, 13, 21, 0.9, accent(palette.blue)), side * 21, 23, 0);
    }
    if (loaded) {
      for (const x of [-10, 10]) {
        place(group, block(12, 9, 8, 1.5, palette.lightWood), x, 20.8, 0);
        const sheep = place(
          group,
          mesh(new THREE.SphereGeometry(6.3, 20, 14), palette.snow),
          x,
          26.5,
          0,
        );
        sheep.scale.set(1.3, 0.85, 0.8);
        place(group, mesh(new THREE.SphereGeometry(3.5, 16, 12), palette.darkWood), x + 5.6, 27, 0);
      }
    }
  } else {
    // Rounded closed mail van with embossed envelope panels and sliding-door trim.
    place(group, block(42, 18, 21.8, 2.3, accent(palette.gold)), 0, 25, 0);
    place(group, block(45, 4, 24, 1.5, palette.darkWood), 0, 34.4, 0);
    for (const side of [-1, 1]) {
      place(group, block(20, 12, 1.3, 0.8, palette.lightWood), 0, 25, side * 10.8);
      place(group, block(16, 8, 0.9, 0.5, palette.snow), 0, 25, side * 11.5);
      for (const slope of [-1, 1]) {
        const flap = place(
          group,
          block(8, 1.1, 0.7, 0.2, palette.darkWood),
          slope * 3.4,
          25.8,
          side * 11.9,
        );
        flap.rotation.z = slope * 0.42;
      }
      if (loaded) place(group, block(6, 5, 1.6, 0.5, palette.red), 15, 24, side * 10.8);
    }
  }
  return group;
}
