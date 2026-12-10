import {
  BufferGeometry,
  CapsuleGeometry,
  ExtrudeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Shape,
  SphereGeometry,
  Vector3,
  type Material,
} from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { block, mesh, place, turned } from './geometry';
import type { Palette } from './materials';

export const SLEIGH_OFFSET = 29;
export const REINDEER_OFFSET = 28;
export const REINDEER_SPACING = 11.3;
export const SLEIGH_HAND = [12.4, 27.6, 7.3] as const;
export const DEER_COLLAR = [1.5, 21.7, 0] as const;

type Point = [number, number, number];
type Section = [y: number, x: number, z: number, radiusX: number, radiusZ: number];

function oval(
  parent: Group,
  material: Material,
  x: number,
  y: number,
  z: number,
  rx: number,
  ry: number,
  rz: number,
) {
  const part = place(parent, mesh(new SphereGeometry(1, 32, 24), material), x, y, z);
  part.scale.set(rx, ry, rz);
  return part;
}

function roundBar(parent: Group, material: Material, from: Point, to: Point, radius: number) {
  const a = new Vector3(...from);
  const d = new Vector3(...to).sub(a);
  const center = a.addScaledVector(d, 0.5);
  const part = place(
    parent,
    mesh(new CapsuleGeometry(radius, d.length(), 5, 16), material),
    center.x,
    center.y,
    center.z,
  );
  part.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), d.normalize());
  return part;
}

// A closed, smooth sculpted volume with editable elliptical cross sections.
// Used for the floppy hat and the beard instead of stacking disconnected balls.
function carved(parent: Group, material: Material, sections: Section[]) {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const sides = 32;
  const rows = (sections.length - 1) * 4;
  for (let row = 0; row <= rows; row++) {
    const index = Math.min(sections.length - 2, Math.floor(row / 4));
    const t = row / 4 - index;
    const a = sections[Math.max(0, index - 1)];
    const b = sections[index];
    const c = sections[index + 1];
    const d = sections[Math.min(sections.length - 1, index + 2)];
    const interpolate = (k: number) =>
      0.5 *
      (2 * b[k] +
        (-a[k] + c[k]) * t +
        (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t +
        (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t * t * t);
    const [y, x, z, rx, rz] = [0, 1, 2, 3, 4].map(interpolate);
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2;
      positions.push(
        x + Math.max(0.12, rx) * Math.cos(angle),
        y,
        z - Math.max(0.12, rz) * Math.sin(angle),
      );
      uvs.push(j / sides, row / rows);
      if (row < rows) {
        const a = row * sides + j;
        const b = row * sides + ((j + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  // Cap both ends so this sculpture also works in the solid STL exporter.
  for (const [row, flip] of [
    [0, true],
    [rows, false],
  ] as const) {
    const section = sections[flip ? 0 : sections.length - 1];
    const center = positions.length / 3;
    positions.push(section[1], section[0], section[2]);
    uvs.push(0.5, row / rows);
    for (let j = 0; j < sides; j++) {
      const a = row * sides + j;
      const b = row * sides + ((j + 1) % sides);
      indices.push(center, flip ? b : a, flip ? a : b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  parent.add(mesh(geometry, material));
}

// Extra samples and smoothly joined bevel normals give the carved toy its soft edges.
function sculptedProfile(shape: Shape, depth: number, bevel: number, material: Material) {
  const outline = new ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 6,
    curveSegments: 16,
    steps: 1,
  });
  outline.translate(0, 0, -depth / 2 + bevel);
  const geometry = toCreasedNormals(outline, Math.PI / 3);
  const uv = geometry.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 75, uv.getY(i) / 38);
  return mesh(geometry, material);
}

function colorRegion(parent: Group, name: string) {
  const group = new Group();
  group.name = name;
  parent.add(group);
  return group;
}

function star() {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const radius = i % 2 === 0 ? 4.3 : 2.1;
    const angle = Math.PI / 2 + (i * Math.PI) / 5;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function buildSleigh(palette: Palette) {
  const sleigh = new Group();
  sleigh.name = 'sleigh';
  const lacquer = palette.sleighRed;
  const timber = palette.sleighHoney;
  const ivory = palette.sleighCream;
  const cocoa = palette.sleighCocoa;
  const red = colorRegion(sleigh, 'Cranberry lacquer');
  const gold = colorRegion(sleigh, 'Honey wood');
  const white = colorRegion(sleigh, 'Ivory fur and gift wrap');
  const dark = colorRegion(sleigh, 'Chocolate leather');

  // Sweeping coachwork, with a deep rounded belly and pronounced rolled back.
  const side = new Shape();
  side.moveTo(-23, 26);
  side.bezierCurveTo(-26.7, 29.1, -27.1, 34.2, -20.7, 32.4);
  side.bezierCurveTo(-12.4, 30.5, -10, 17, 0.4, 17.3);
  side.bezierCurveTo(11.8, 17.6, 12.3, 26.1, 17.2, 26);
  side.bezierCurveTo(22.9, 26.4, 24.1, 21.4, 19.2, 13.3);
  side.bezierCurveTo(15.2, 6.9, 8.3, 7.2, 1, 7.2);
  side.lineTo(-13, 7.2);
  side.bezierCurveTo(-20.5, 7.2, -22.6, 16.1, -23, 26);
  side.closePath();
  const floor = new Shape();
  floor.moveTo(-22, 13);
  floor.bezierCurveTo(-19, 7.8, -16, 7.4, -11, 7.4);
  floor.lineTo(5.5, 7.4);
  floor.bezierCurveTo(13, 7.4, 17, 10.4, 19.2, 15.1);
  floor.lineTo(17.6, 18.5);
  floor.bezierCurveTo(13, 12.5, 8, 12.9, 4, 12.9);
  floor.lineTo(-22, 14.5);
  floor.closePath();
  red.add(sculptedProfile(floor, 24, 1.4, lacquer));
  place(red, block(6, 19, 24, 2.6, lacquer), -20, 21.7, 0);
  place(red, block(6.5, 12.6, 23.6, 2.5, lacquer), 17, 17.6, 0);
  place(dark, block(17.5, 4.8, 21, 2.1, cocoa), -1.8, 13.6, 0);

  // A broad, continuous pair of curled runners, with a rolled scroll at each end.
  const runner = new Shape();
  runner.moveTo(-26.5, 2.2);
  runner.bezierCurveTo(-30, 4.6, -29.4, 9.4, -26.4, 10.9);
  runner.bezierCurveTo(-23, 12.6, -20.3, 10.2, -21.1, 7.8);
  runner.bezierCurveTo(-22, 5.7, -25.2, 7.3, -24.6, 5.1);
  runner.quadraticCurveTo(-24, 4.2, -20.4, 4.2);
  runner.lineTo(16.7, 4.2);
  runner.bezierCurveTo(23.5, 4.2, 24.1, 12.2, 20.2, 13.7);
  runner.bezierCurveTo(17.7, 14.2, 16.1, 10.3, 12.8, 12.1);
  runner.bezierCurveTo(9, 15.5, 14.4, 20.2, 19.2, 19);
  runner.bezierCurveTo(31.3, 16.6, 30.7, 0.95, 17.3, 0.95);
  runner.lineTo(-21.1, 0.95);
  runner.quadraticCurveTo(-24.8, 0.95, -26.5, 2.2);
  runner.closePath();

  for (const sign of [-1, 1]) {
    const z = sign * 10.6;
    place(red, sculptedProfile(side, 5.0, 1.55, lacquer), 0, 0, z);
    place(gold, sculptedProfile(runner, 4.8, 0.95, timber), 0, 0, z);
    for (const x of [-14.7, 9]) {
      roundBar(gold, timber, [x + 1, 3.4, z], [x, 8.8, z], 2.3);
    }
    const emblem = place(
      gold,
      sculptedProfile(star(), 1.8, 0.48, timber),
      -13.1,
      17.8,
      sign * 13.1,
    );
    emblem.rotation.z = sign * 0.18;
  }

  // Rounded sack, ribbon and a parcel tucked behind the seat.
  oval(white, ivory, -14.6, 28.6, -2.2, 7.1, 9, 8.2).rotation.z = -0.2;
  oval(dark, cocoa, -15.8, 35.4, -2.2, 3.7, 1.5, 4.2);
  oval(white, ivory, -16.5, 37.5, -2.2, 4, 2.6, 4.5);
  oval(dark, cocoa, -14.7, 35.8, 1.7, 2.4, 1.15, 1.7).rotation.z = 0.5;
  place(gold, block(8.1, 10, 8.6, 1.0, timber), -13.2, 24.7, 6.1).rotation.z = -0.12;
  place(red, block(2.1, 10.54, 8.9, 0.35, lacquer), -13.2, 24.7, 6.1).rotation.z = -0.12;
  place(red, block(8.4, 10.3, 2.1, 0.35, lacquer), -13.2, 24.7, 6.1).rotation.z = -0.12;
  oval(red, lacquer, -13.9, 30.1, 4.4, 1.5, 1.1, 2.2).rotation.x = -0.4;
  oval(red, lacquer, -13.9, 30.1, 7.8, 1.5, 1.1, 2.2).rotation.x = 0.4;

  // Big soft coat, fur hem, belt and rounded gloves.
  oval(red, lacquer, -1.2, 23.4, 0, 10.3, 10.6, 9.9);
  oval(white, ivory, -0.7, 16.2, 0, 9.7, 2.5, 10.1);
  oval(dark, cocoa, -0.1, 21.8, 0, 10.4, 1.5, 10);
  place(gold, block(2.4, 3.6, 4.4, 0.8, timber), 10.0, 21.8, 0);
  for (const sign of [-1, 1]) {
    // Shoulder pivots preserve the approved pose and keep the reins attached
    // to the moving gloves when Santa gently responds to the team.
    const arm = place(sleigh, new Group(), -0.7, 29.2, sign * 6.8);
    arm.name = 'santa-arm-' + sign;
    oval(arm, lacquer, 5, -0.8, sign * 0.2, 6.7, 4.0, 3.8).rotation.z = -0.12;
    oval(arm, ivory, 10.3, -1.4, sign * 0.5, 2.5, 3.3, 3.1);
    oval(arm, timber, 12.7, -1.6, sign * 0.5, 2.8, 2.7, 2.7);
    const hand = place(
      arm,
      new Group(),
      SLEIGH_HAND[0] + 0.7,
      SLEIGH_HAND[1] - 29.2,
      sign * (SLEIGH_HAND[2] - 6.8),
    );
    hand.name = 'santa-hand-' + sign;
  }

  // Give the head its own pivot: it nods with the flying sleigh.
  const head = place(sleigh, new Group(), 0.3, 32, 0);
  head.name = 'santa-head';
  const face = colorRegion(head, 'Warm wooden face');
  const fur = colorRegion(head, 'Sculpted ivory beard and trim');
  const hat = colorRegion(head, 'Soft cranberry hat');
  const details = colorRegion(head, 'Friendly face');
  oval(face, timber, 1.1, 8.0, 0, 8.0, 8.3, 7.8);
  carved(fur, ivory, [
    [-6.5, 5.2, 0, 0.3, 0.45],
    [-4.4, 5.1, 0, 3.5, 4.1],
    [-1.5, 3.5, 0, 6.2, 6.5],
    [2.4, 1.6, 0, 8.1, 8.1],
    [5.0, 0.8, 0, 8.6, 8.2],
    [7.8, -1.4, 0, 8.1, 8.1],
    [10.3, -3.2, 0, 5.7, 6.8],
    [13, -3.3, 0, 4.2, 5.4],
  ]);
  oval(details, cocoa, 9.4, 5.5, 0, 0.8, 1.15, 1.85);
  for (const sign of [-1, 1]) {
    const whisker = oval(fur, ivory, 8.15, 7.2, sign * 2.5, 1.65, 1.4, 3.55);
    whisker.rotation.set(-sign * 0.29, -sign * 0.37, 0);
    const eye = oval(details, cocoa, 7.95, 10.3, sign * 3.45, 0.73, 0.95, 0.76);
    eye.rotation.y = -sign * 0.48;
    oval(fur, ivory, 7.1, 12.2, sign * 3.45, 0.73, 0.6, 1.45).rotation.x = sign * 0.17;
  }
  oval(face, timber, 8.9, 8.6, 0, 2.1, 1.65, 2.0);
  oval(fur, ivory, 0.1, 14.25, 0, 8.8, 2.45, 8.5).rotation.z = -0.13;
  carved(hat, lacquer, [
    [14.2, 0, 0, 7.2, 7.25],
    [16, -0.65, 0, 7.15, 7.1],
    [18.5, -1.8, 0.05, 6.8, 6.3],
    [20.3, -3.4, 0.2, 6.6, 5.3],
    [21.85, -4.6, 0.55, 5.0, 3.85],
    [22.6, -5.5, 0.85, 3.15, 2.15],
    [22.95, -5.9, 1.15, 0.3, 0.5],
  ]);
  oval(hat, lacquer, -9.3, 19.7, 0.8, 4.3, 3.05, 3.75).rotation.z = 0.5;
  oval(fur, ivory, -12.1, 17.85, 1.3, 3.15, 3.15, 3.15);
  return sleigh;
}

function antlerShape() {
  const a = new Shape();
  a.moveTo(1.8, -1.2);
  a.quadraticCurveTo(0.9, 2, 0.5, 4.5);
  a.bezierCurveTo(1.8, 5.7, 4.1, 7.0, 3.4, 9.2);
  a.quadraticCurveTo(2.9, 10.3, 1.7, 9.8);
  a.quadraticCurveTo(0.7, 9.2, -0.3, 7.2);
  a.quadraticCurveTo(-0.7, 9.5, -0.1, 12.4);
  a.quadraticCurveTo(0.4, 14.8, -1.45, 14.9);
  a.quadraticCurveTo(-3.2, 15.0, -3.7, 12.9);
  a.quadraticCurveTo(-4, 11.0, -3.4, 9.0);
  a.quadraticCurveTo(-5.2, 9.8, -6.15, 11.9);
  a.quadraticCurveTo(-7.1, 13.6, -8.6, 12.6);
  a.quadraticCurveTo(-10, 11.4, -8.3, 8.9);
  a.quadraticCurveTo(-6.5, 6.4, -3.15, 5.65);
  a.quadraticCurveTo(-2.25, 3.0, -1.9, -1.2);
  a.closePath();
  return a;
}

function buildReindeer(palette: Palette, name: string, leading: boolean) {
  const deer = new Group();
  deer.name = name;
  const timber = palette.sleighHoney;
  const ivory = palette.sleighCream;
  const lacquer = palette.sleighRed;
  const cocoa = palette.sleighCocoa;
  const brown = colorRegion(deer, 'Honey wood body');
  const white = colorRegion(deer, 'Ivory bib');
  const red = colorRegion(deer, 'Cranberry harness');
  const dark = colorRegion(deer, 'Chocolate hooves and details');

  // Plump, gently tilted body and a short neck, like a hand-carved nursery toy.
  oval(brown, timber, -3.2, 15.3, 0, 13.0, 8.5, 7.45).rotation.z = 0.08;
  oval(brown, timber, 6.3, 17.5, 0, 6.3, 7.15, 6.3);
  oval(brown, timber, 7.6, 21.3, 0, 5.25, 6.4, 5.05).rotation.z = -0.18;
  oval(white, ivory, 10.4, 19.9, 0, 2.65, 4.9, 4.3).rotation.z = -0.22;
  const tail = place(deer, new Group(), -14.1, 17.0, 0);
  tail.name = 'deer-tail';
  oval(tail, timber, -1.3, 1.2, 0, 2.8, 3.2, 2.65).rotation.z = 0.5;
  // A real raised harness band with a round little sleigh bell, not a spot of paint.
  oval(red, lacquer, 1.3, 15.9, 0, 2.4, 9.0, 7.6).rotation.z = 0.08;
  oval(red, lacquer, 7.5, 22.1, 0, 5.6, 2.05, 5.45).rotation.z = -0.21;
  oval(brown, timber, 12.3, 20.5, 0, 2.15, 2.5, 2.25);
  oval(dark, cocoa, 13.95, 19.65, 0, 0.65, 0.45, 0.8);

  // Oversized, friendly head, little ears and softly bevelled carved antlers.
  const head = place(deer, new Group(), 7.6, 23.0, 0);
  head.name = 'deer-head';
  head.scale.set(1.12, 1.05, 1.055);
  const headWood = colorRegion(head, 'Rounded honey wood head');
  const cream = colorRegion(head, 'Ivory muzzle and inner ears');
  const eyes = colorRegion(head, 'Chocolate eyes and antlers');
  const nose = colorRegion(head, 'Rudolph nose');
  oval(headWood, timber, 2.4, 5.7, 0, 7.9, 7.9, 6.95);
  oval(cream, ivory, 8.55, 3.1, 0, 4.45, 4.7, 5.2).rotation.z = 0.12;
  oval(leading ? nose : eyes, leading ? lacquer : cocoa, 11.9, 5.3, 0, 2.1, 1.95, 2.4);
  for (const sign of [-1, 1]) {
    const ear = place(head, new Group(), -1.45, 9.8, sign * 6.5);
    ear.name = 'deer-ear-' + sign;
    ear.rotation.set(sign * 0.38, -sign * 0.73, 0);
    oval(ear, timber, 0, 0, 0, 1.65, 3.05, 3.35);
    oval(ear, ivory, 1.28, 0.1, 0, 0.68, 2.25, 2.45);
    oval(eyes, cocoa, 6.3, 7.0, sign * 5.95, 0.8, 1.1, 0.8).rotation.y = -sign * 0.3;
    const antler = place(
      eyes,
      sculptedProfile(antlerShape(), 3.7, 0.8, cocoa),
      0.6,
      10.8,
      sign * 3.8,
    );
    antler.scale.set(0.84, 0.78, 0.9);
    antler.rotation.x = sign * 0.27;
    antler.rotation.z = -0.1;
  }
  // A single gently curved, closed relief makes the smiling expression.
  const smile = new Shape();
  smile.moveTo(-2.45, 1.1);
  smile.quadraticCurveTo(-1.75, -1.0, 0, -0.85);
  smile.quadraticCurveTo(1.75, -1.0, 2.45, 1.1);
  smile.quadraticCurveTo(2.1, 1.3, 1.87, 0.95);
  smile.quadraticCurveTo(1.25, -0.47, 0, -0.45);
  smile.quadraticCurveTo(-1.25, -0.47, -1.87, 0.95);
  smile.quadraticCurveTo(-2.1, 1.3, -2.45, 1.1);
  smile.closePath();
  place(eyes, sculptedProfile(smile, 1.3, 0.14, cocoa), 12.1, 1.7, 0).rotation.y = Math.PI / 2;

  // Thick, short rounded legs with individual hip and knee pivots, and broad
  // dark hooves. The neutral pose remains an exportable connected sculpture.
  for (const [index, fore, sign] of [
    [0, true, -1],
    [1, true, 1],
    [2, false, -1],
    [3, false, 1],
  ] as const) {
    const hip = place(deer, new Group(), fore ? 5 : -10.0, 11.5, sign * 4.65);
    hip.name = 'leg-' + index;
    const kneeX = fore ? 0.7 : -1.15;
    const upperRoot = fore ? 2.8 : 3.05;
    carved(hip, timber, [
      [-5.9, kneeX, 0, 1.7, 1.6],
      [-4.9, kneeX, 0, 2.24, 2.12],
      [-2.5, kneeX * 0.5, 0, 2.48, 2.42],
      [0, 0, 0, upperRoot, 2.65],
      [2.1, 0.1, 0, 2.5, 2.32],
      [3.3, 0.2, 0, 0.6, 0.5],
    ]);
    const knee = place(hip, new Group(), kneeX, -4.9, 0);
    knee.name = 'knee';
    const hoofX = fore ? 0.6 : -0.55;
    carved(knee, timber, [
      [-4.8, hoofX, 0, 1.72, 1.67],
      [-3.2, hoofX, 0, 2.13, 2.04],
      [-1.2, hoofX * 0.35, 0, 2.28, 2.2],
      [0.3, 0, 0, 2.26, 2.16],
      [1.9, 0, 0, 1.4, 1.45],
    ]);
    const hoof = turned(
      [
        [0, 0],
        [2.0, 0],
        [2.45, 0.2],
        [2.72, 0.72],
        [2.75, 1.45],
        [2.6, 3.0],
        [2.35, 3.65],
        [0, 3.65],
      ],
      cocoa,
      32,
    );
    hoof.name = 'hoof';
    place(knee, hoof, hoofX, -6.6, 0).scale.set(1.04, 1, 0.92);
  }
  return deer;
}

const up = new Vector3(0, 1, 0);

/** Reposition the slender leather reins as the independent parts of the team move. */
export function updateSleighReins(rig: Group, flightPhase?: number) {
  const sleigh = rig.getObjectByName('sleigh')!;
  for (const side of [-1, 1]) {
    const deer = rig.getObjectByName('deer-' + side)!;
    const reins = rig.getObjectByName('reins-' + side)!;
    const hand = sleigh.getObjectByName('santa-hand-' + side)!;
    const a = rig.worldToLocal(hand.getWorldPosition(new Vector3()));
    const b = rig.worldToLocal(deer.localToWorld(new Vector3(...DEER_COLLAR)));
    // A stretched rein becomes taut; a shorter span hangs lower. Add only a
    // little traveling ripple, with both ends pinned to the hand and harness.
    const slack =
      flightPhase === undefined
        ? 2.5
        : Math.max(0.6, Math.min(3.7, 2.5 - (a.distanceTo(b) - 46.6) * 0.18));
    const points = Array.from({ length: reins.children.length + 1 }, (_, i) => {
      const t = i / reins.children.length;
      const point = a.clone().lerp(b, t);
      const envelope = Math.sin(Math.PI * t);
      point.y -= slack * envelope;
      if (flightPhase !== undefined) {
        const wave = flightPhase + side * 0.7 - t * Math.PI * 1.6;
        point.y += 0.52 * envelope * Math.sin(wave);
        point.z += 0.24 * envelope * Math.sin(wave + 0.6);
      }
      return point;
    });
    for (const [i, part] of reins.children.entries()) {
      const direction = points[i + 1].clone().sub(points[i]);
      part.position.copy(points[i]).addScaledVector(direction, 0.5);
      part.scale.y = direction.length() + 1.1;
      part.quaternion.setFromUnitVectors(up, direction.normalize());
    }
  }
}

export function buildSantaSleigh(palette: Palette) {
  const rig = new Group();
  rig.name = "Santa's sleigh";
  place(rig, buildSleigh(palette), -SLEIGH_OFFSET, 0, 0);
  for (const side of [-1, 1]) {
    place(
      rig,
      buildReindeer(palette, 'deer-' + side, side === 1),
      REINDEER_OFFSET,
      0,
      side * REINDEER_SPACING,
    );
    const reins = new Group();
    reins.name = 'reins-' + side;
    rig.add(reins);
    for (let i = 0; i < 7; i++)
      reins.add(mesh(new CylinderGeometry(0.94, 0.94, 1, 16), palette.sleighCocoa));
  }
  updateSleighReins(rig);
  return rig;
}
