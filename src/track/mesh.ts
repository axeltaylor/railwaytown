import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  ShapeUtils,
  Vector2,
  type Material,
} from 'three';
import {
  isCurve,
  isDeck,
  isValley,
  trackElevation,
  sampleTrack,
  trackLength,
  trackShape,
  transformPose,
  TURN_RADIUS,
  type Pose,
  type TrackKind,
  type Variant,
} from './path';
import { addBridgeSupport } from './supports';
import { connectorContour, END_LENGTH, HALF_WIDTH, JOIN_GAP } from './dimensions';
import { MATERIAL_NAMES, reliefPattern, sampleRelief } from './relief';
import { sampleValley, valleyColor, valleyHalfProfile } from './valley';

export { CONNECTOR_CENTER } from './dimensions';

const TRACK_MATERIALS = [...MATERIAL_NAMES, 'mountain'] as const;
type TrackMaterialName = (typeof TRACK_MATERIALS)[number];
export type TrackMaterials = Record<TrackMaterialName, Material>;

const RAMP_FOOT_BEVEL = 9;
export const TRACK_HEIGHT = 10;
const CENTER_EDGE = 6.5;

// Cross section, measured from the track's centerline. The shoulders carry the
// ornament. The two open wheel channels are 3.2 mm below the running surface.
const HALF_PROFILE: [number, number][] = [
  [CENTER_EDGE, TRACK_HEIGHT],
  [8.6, TRACK_HEIGHT],
  [9.5, 9.6],
  [9.9, 7.2],
  [10.4, 6.8],
  [12.5, 6.8],
  [13, 7.2],
  [13.4, 9.6],
  [14.2, TRACK_HEIGHT],
  [14.8, TRACK_HEIGHT],
  [15.4, TRACK_HEIGHT],
  [16, TRACK_HEIGHT],
  [16.6, TRACK_HEIGHT],
  [17.2, TRACK_HEIGHT],
  [17.8, TRACK_HEIGHT],
  [18.4, TRACK_HEIGHT],
  [18.9, TRACK_HEIGHT],
  [19.5, 9.65],
  [HALF_WIDTH, 8.9],
];
const PROFILE = [...HALF_PROFILE.map(([z, y]) => [-z, y]).reverse(), ...HALF_PROFILE];
const VALLEY_HALF_PROFILE = valleyHalfProfile(HALF_PROFILE);
const VALLEY_PROFILE = [
  ...VALLEY_HALF_PROFILE.map(([z, y]) => [-z, y] as [number, number]).reverse(),
  ...VALLEY_HALF_PROFILE,
];

type Triangle = [number, number, number, TrackMaterialName];
type Point = [number, number, number];

export function buildTrack(kind: TrackKind, variant: Variant, materials: TrackMaterials): Group {
  const length = trackLength(kind);
  const reliefs = reliefPattern(variant, length);
  const valley = isValley(kind);
  const profile = valley ? VALLEY_PROFILE : PROFILE;
  const top: Point[] = [];
  const tints: number[] = [];
  const triangles: Triangle[] = [];

  function surface(
    s: number,
    z: number,
    color = false,
  ): { z: number; height: number; material: TrackMaterialName; tint?: Color } {
    const [height, material] = sampleRelief(reliefs, s, z);
    if (!valley) return { z, height, material };
    const terrain = sampleValley(s, z, length, kind === 'left-valley');
    return {
      z: terrain.z,
      height: height + terrain.lift,
      material: terrain.mountain ? 'mountain' : material,
      tint: color ? valleyColor(terrain.coverage, terrain.fraction, variant) : undefined,
    };
  }

  function point(pose: Pose, x: number, z: number, y: number, tint?: Color): number {
    const world = transformPose(pose, { x, z, heading: 0 });
    if (valley) tints.push(tint?.r ?? 1, tint?.g ?? 1, tint?.b ?? 1);
    return top.push([world.x, y, world.z]) - 1;
  }

  function face(a: number, b: number, c: number, material: TrackMaterialName = 'wood') {
    const [ax, , az] = top[a];
    const [bx, , bz] = top[b];
    const [cx, , cz] = top[c];
    const normalY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    triangles.push(normalY > 0 ? [a, b, c, material] : [a, c, b, material]);
  }

  const sections = Math.ceil((length - 2 * END_LENGTH) / (reliefs.length ? 0.6 : 2.2));
  const rows: number[][] = [];
  for (let row = 0; row <= sections; row++) {
    const s = END_LENGTH + ((length - 2 * END_LENGTH) * row) / sections;
    const pose = sampleTrack(kind, s);
    rows.push(
      profile.map(([z, y]) => {
        const section = surface(s, z, true);
        return point(pose, 0, section.z, y + section.height, section.tint);
      }),
    );
    if (row === 0) continue;
    const prev = rows[row - 1];
    const current = rows[row];
    const ds = (length - 2 * END_LENGTH) / sections;
    for (let column = 0; column < profile.length - 1; column++) {
      const z = profile[column][0];
      const dz = profile[column + 1][0] - z;
      face(
        prev[column],
        prev[column + 1],
        current[column],
        surface(s - (2 * ds) / 3, z + dz / 3).material,
      );
      face(
        prev[column + 1],
        current[column + 1],
        current[column],
        surface(s - ds / 3, z + (2 * dz) / 3).material,
      );
    }
  }

  for (const entrance of [true, false]) {
    const pose = sampleTrack(kind, entrance ? 0 : length);
    const line = rows[entrance ? 0 : sections];
    const lip = profile.map(([z, y]) => point(pose, entrance ? JOIN_GAP : -JOIN_GAP, z, y));
    const contour = connectorContour(entrance).map(([x, z]) => point(pose, x, z, TRACK_HEIGHT));
    const cap = [lip];
    const capSections = !isCurve(kind) ? 1 : 8;
    for (let row = 1; row < capSections; row++) {
      const s = JOIN_GAP + ((END_LENGTH - JOIN_GAP) * row) / capSections;
      const section = sampleTrack(kind, entrance ? s : length - s);
      cap.push(profile.map(([z, y]) => point(section, 0, z, y)));
    }
    cap.push(line);
    for (let i = 0; i < profile.length - 1; i++) {
      if (profile[i][0] === -CENTER_EDGE) {
        const indices = [
          ...cap.map((row) => row[i]).reverse(),
          ...contour,
          ...cap.map((row) => row[i + 1]),
        ];
        const polygon = indices.map((index) => new Vector2(top[index][0], top[index][2]));
        for (const [a, b, c] of ShapeUtils.triangulateShape(polygon, []))
          face(indices[a], indices[b], indices[c]);
      } else {
        for (let row = 0; row < capSections; row++) {
          const near = cap[row];
          const far = cap[row + 1];
          face(far[i], near[i], far[i + 1]);
          face(near[i], near[i + 1], far[i + 1]);
        }
      }
    }
  }

  const sides = new Map<string, [number, number]>();
  const byMaterial = TRACK_MATERIALS.map(() => [] as number[]);
  const direction = trackShape(kind) === 'right' ? 1 : -1;
  const curved = isCurve(kind);
  // A cross-section of a bend has one running distance across both wheel channels.
  const distances = top.map(([x, , z]) =>
    curved ? TURN_RADIUS * Math.atan2(x, TURN_RADIUS - direction * z) : x,
  );
  const positions = top.flatMap(([x, y, z], i) => [x, y + trackElevation(kind, distances[i]), z]);
  const topUvs = top.flatMap(([x, , z], i) => {
    const lateral = curved
      ? direction * (TURN_RADIUS - Math.hypot(x, TURN_RADIUS - direction * z))
      : z;
    return [distances[i] / length, (lateral + HALF_WIDTH) / (2 * HALF_WIDTH)];
  });
  const uv = [...topUvs, ...topUvs];
  const bottom = top.length;
  for (const [i, [x, , z]] of top.entries()) {
    const elevation = trackElevation(kind, distances[i]);
    const landing = Math.min(distances[i], length - distances[i]);
    // The wedge rests on the table, with a recess below the raised connector.
    const underside = isDeck(kind)
      ? elevation
      : elevation *
        Math.max(0, Math.min(1, (END_LENGTH + RAMP_FOOT_BEVEL - landing) / RAMP_FOOT_BEVEL));
    positions.push(x, underside, z);
  }
  for (const [a, b, c, material] of triangles) {
    byMaterial[TRACK_MATERIALS.indexOf(material)].push(a, b, c);
    byMaterial[0].push(a + bottom, c + bottom, b + bottom);
    for (const [from, to] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const key = `${Math.min(from, to)},${Math.max(from, to)}`;
      if (!sides.delete(key)) sides.set(key, [from, to]);
    }
  }

  // Give the vertical edge its own normals while retaining coincident vertices
  // at the mating surfaces and the bevel.
  const sideVertices = new Map<number, number>();
  function sideVertex(index: number): number {
    const existing = sideVertices.get(index);
    if (existing !== undefined) return existing;
    const next = positions.length / 3;
    positions.push(...positions.slice(index * 3, index * 3 + 3));
    uv.push(uv[index * 2], uv[index * 2 + 1] + positions[index * 3 + 1] / (2 * HALF_WIDTH));
    sideVertices.set(index, next);
    return next;
  }
  for (const [a, b] of sides.values()) {
    const aTop = sideVertex(a);
    const bTop = sideVertex(b);
    const aBase = sideVertex(a + bottom);
    const bBase = sideVertex(b + bottom);
    byMaterial[0].push(bTop, aTop, aBase, bTop, aBase, bBase);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  if (valley) {
    const colors = new Float32Array(positions.length).fill(1);
    colors.set(tints);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  }
  geometry.setIndex(byMaterial.flat());
  let start = 0;
  byMaterial.forEach((indices, material) => {
    if (indices.length > 0) geometry.addGroup(start, indices.length, material);
    start += indices.length;
  });
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const mesh = new Mesh(
    geometry,
    TRACK_MATERIALS.map((name) => materials[name]),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const group = new Group();
  group.add(mesh);
  if (isDeck(kind)) addBridgeSupport(group, kind, materials);
  return group;
}
