import { Color, MathUtils } from 'three';
import { HALF_WIDTH, VALLEY_HALF_WIDTH, valleyHalfWidth } from './dimensions';
import { trackLength, type Variant } from './path';

const SHOULDER = 19.5;
const EDGE_STEPS = 16;

// Preserve the regular shoulder and connector profile, even where the foothills
// widen out. Subdivide the outer bevel to make room for the mountain surface.
export function valleyHalfProfile(profile: [number, number][]): [number, number][] {
  const [edge, height] = profile[profile.length - 1];
  const [shoulder, shoulderHeight] = profile[profile.length - 2];
  return [
    ...profile.slice(0, -1),
    ...Array.from({ length: EDGE_STEPS }, (_, i): [number, number] => {
      const t = (i + 1) / EDGE_STEPS;
      return [shoulder + (edge - shoulder) * t, shoulderHeight + (height - shoulderHeight) * t];
    }),
  ];
}

// Two staggered ridges with a lower foreground reveal the open route between
// them. On curves the taller ridge is outside the bend. Each peak has a full
// sloping base, so it is part of the printed solid.
// [position along a straight, position across foothill, radii along/across, height]
const RIDGES = [
  [
    [48, 0.58, 32, 0.42, 61],
    [91, 0.64, 37, 0.35, 47],
  ],
  [
    [46, 0.66, 30, 0.33, 34],
    [88, 0.57, 35, 0.42, 44],
  ],
] as const;

export function sampleValley(s: number, z: number, length: number, mirror: boolean) {
  const t = (Math.abs(z) - SHOULDER) / (HALF_WIDTH - SHOULDER);
  const width = valleyHalfWidth(s, length);
  const spread = (width - HALF_WIDTH) / (VALLEY_HALF_WIDTH - HALF_WIDTH);
  if (t <= 0) return { z, lift: 0, coverage: 0, fraction: 0, mountain: false };

  let height = 0;
  let fraction = 0;
  const along = (s / length) * trackLength('straight');
  for (const [cx, cz, rx, rz, summit] of RIDGES[z < 0 !== mirror ? 0 : 1]) {
    const radius = Math.hypot((along - cx) / rx, (t - cz) / rz);
    const slope = Math.max(0, 1 - radius) ** 0.9;
    const h = summit * slope * spread;
    if (h > height) {
      height = h;
      fraction = slope;
    }
  }
  return {
    z: Math.sign(z) * (SHOULDER + t * (width - SHOULDER)),
    lift: height - 5 * t * spread,
    coverage: t * spread,
    fraction,
    mountain: true,
  };
}

const wood = new Color(0xf0c499);
const grass = new Color(0x7d8847);
const stone = new Color(0xa6a19a);
const snow = new Color(0xfff1de);

// Paint the slopes continuously across triangles rather than choosing one
// color per face. The underlying peaks remain raised in an STL.
export function valleyColor(coverage: number, fraction: number, variant: Variant) {
  return (variant === 'winter' || variant === 'christmas' ? snow : grass)
    .clone()
    .lerp(stone, MathUtils.smoothstep(fraction, 0.19, 0.37))
    .lerp(snow, MathUtils.smoothstep(fraction, 0.61, 0.76))
    .lerp(wood, 1 - MathUtils.smoothstep(coverage, 0, 0.09));
}
