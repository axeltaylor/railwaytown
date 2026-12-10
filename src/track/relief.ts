import type { Variant } from './path';

export const MATERIAL_NAMES = [
  'wood',
  'leaf',
  'petal',
  'gold',
  'stone',
  'snow',
  'christmasGreen',
  'red',
] as const;
export type MaterialName = (typeof MATERIAL_NAMES)[number];

type Relief = {
  x: number;
  z: number;
  length: number;
  width: number;
  height: number;
  angle: number;
  material: MaterialName;
};

export function reliefPattern(variant: Variant, length: number): Relief[] {
  const reliefs: Relief[] = [];
  if (variant === 'classic') return reliefs;
  if (variant === 'christmas') {
    // Both shoulders carry soft snowbanks and chunky holly motifs. Nothing
    // reaches the wheel grooves or the flat mating landings at the ends.
    for (const side of [-1, 1]) {
      const z = side * 16.75;
      for (const fraction of [0.23, 0.45, 0.57, 0.79]) {
        const x = length * fraction;
        reliefs.push({
          x,
          z,
          length: 7.7,
          width: 2.2,
          height: 1.85,
          angle: side * 0.025,
          material: 'snow',
        });
      }
      for (const fraction of [0.33, 0.69]) {
        const x = length * fraction;
        reliefs.push(
          {
            x: x - 3,
            z,
            length: 3.4,
            width: 1.35,
            height: 1.65,
            angle: side * -0.28,
            material: 'christmasGreen',
          },
          {
            x: x + 3,
            z,
            length: 3.4,
            width: 1.35,
            height: 1.65,
            angle: side * 0.28,
            material: 'christmasGreen',
          },
        );
        for (const [dx, dz] of [
          [-0.8, -0.7],
          [-0.8, 0.7],
          [0.9, 0],
        ] as const) {
          reliefs.push({
            x: x + dx,
            z: z + dz,
            length: 1.25,
            width: 1.05,
            height: 2.4,
            angle: 0,
            material: 'red',
          });
        }
      }
    }
    return reliefs;
  }
  for (const [fraction, side] of [
    [0.24, -1],
    [0.34, -1],
    [0.61, 1],
    [0.73, 1],
    [0.81, 1],
  ]) {
    const x = length * fraction;
    const z = side * 16.65;
    if (variant === 'meadow') {
      reliefs.push({
        x: x - 5,
        z,
        length: 3.5,
        width: 1.15,
        height: 1.25,
        angle: side * 0.32,
        material: 'leaf',
      });
      for (let petal = 0; petal < 5; petal++) {
        const angle = (petal * 2 * Math.PI) / 5;
        reliefs.push({
          x: x + 1.55 * Math.cos(angle),
          z: z + 1.4 * Math.sin(angle),
          length: 1.65,
          width: 1.05,
          height: 1.85,
          angle,
          material: 'petal',
        });
      }
      reliefs.push({ x, z, length: 1.2, width: 1.05, height: 2.15, angle: 0, material: 'gold' });
    } else if (variant === 'alpine') {
      reliefs.push(
        { x, z, length: 4.1, width: 2.25, height: 2.7, angle: side * 0.12, material: 'stone' },
        {
          x: x + 3.8,
          z: z - side * 0.7,
          length: 2.65,
          width: 1.45,
          height: 1.7,
          angle: side * -0.22,
          material: 'stone',
        },
        {
          x: x - 5.4,
          z,
          length: 2.5,
          width: 1.2,
          height: 1.45,
          angle: side * 0.27,
          material: 'leaf',
        },
      );
    } else {
      reliefs.push(
        { x, z, length: 7.4, width: 2.25, height: 1.65, angle: side * 0.08, material: 'snow' },
        {
          x: x + 3,
          z: z + side * 0.3,
          length: 4.9,
          width: 1.8,
          height: 1.15,
          angle: side * -0.1,
          material: 'snow',
        },
      );
    }
  }
  return reliefs;
}

export function sampleRelief(reliefs: Relief[], s: number, z: number): [number, MaterialName] {
  let height = 0;
  let material: MaterialName = 'wood';
  for (const relief of reliefs) {
    const dx = s - relief.x;
    if (Math.abs(dx) > 8 || Math.abs(z - relief.z) > 3) continue;
    const cos = Math.cos(relief.angle);
    const sin = Math.sin(relief.angle);
    const dz = z - relief.z;
    const along = (dx * cos + dz * sin) / relief.length;
    const across = (dz * cos - dx * sin) / relief.width;
    const radial = Math.max(0, 1 - along * along - across * across);
    const bump = relief.height * radial ** 1.5;
    if (bump > height) {
      height = bump;
      material = relief.material;
    }
  }
  return [height, height >= 0.09 ? material : 'wood'];
}
