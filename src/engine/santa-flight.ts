import { Box3, Group, Mesh, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { REINDEER_OFFSET, REINDEER_SPACING, SLEIGH_OFFSET, updateSleighReins } from '../art/santa';
import { poseOnRoute, type Route } from '../world/layout';
import { transformPose } from '../track/path';

const TAU = Math.PI * 2;
const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

// A flying team can extend past a route's end without collapsing both reindeer
// and their sleigh into the same last coordinate.
export function flightPose(route: Route, distance: number) {
  const pose = poseOnRoute(route, distance);
  if (route.closed) return pose;
  const run = distance < 0 ? distance : Math.max(0, distance - route.length);
  return {
    ...pose,
    x: pose.x + run * Math.cos(pose.heading),
    z: pose.z + run * Math.sin(pose.heading),
  };
}

// A repeating six-pose leap: gather, push, stretch, hang, reach, collect.
type GallopBeat = {
  foreHip: number;
  foreKnee: number;
  hindHip: number;
  hindKnee: number;
  lift: number;
  pitch: number;
  surge: number;
};

const gallop: readonly GallopBeat[] = [
  {
    foreHip: -0.12,
    foreKnee: -0.85,
    hindHip: 0.34,
    hindKnee: 0.62,
    lift: 0,
    pitch: -0.08,
    surge: -0.8,
  },
  {
    foreHip: 0.22,
    foreKnee: -0.66,
    hindHip: -0.1,
    hindKnee: 0.48,
    lift: 1.4,
    pitch: 0.1,
    surge: -0.2,
  },
  {
    foreHip: 0.88,
    foreKnee: -0.08,
    hindHip: -0.82,
    hindKnee: 0.12,
    lift: 4.1,
    pitch: 0.13,
    surge: 1.8,
  },
  {
    foreHip: 0.67,
    foreKnee: -0.12,
    hindHip: -0.76,
    hindKnee: 0.1,
    lift: 3.65,
    pitch: 0.025,
    surge: 1.4,
  },
  {
    foreHip: 0.1,
    foreKnee: -0.33,
    hindHip: -0.15,
    hindKnee: 0.42,
    lift: 1.4,
    pitch: -0.1,
    surge: 0.4,
  },
  {
    foreHip: -0.3,
    foreKnee: -0.55,
    hindHip: 0.24,
    hindKnee: 0.55,
    lift: -0.8,
    pitch: -0.125,
    surge: -1.1,
  },
];

/** Sample a periodic pose spline rather than independently swinging each leg.
 * The gathered and extended poses have continuous velocity at every join. */
export function gallopPose(cycles: number): GallopBeat {
  const n = gallop.length;
  const cursor = (((cycles % 1) + 1) % 1) * n;
  const index = Math.floor(cursor);
  const t = cursor - index;
  const a = gallop[(index + n - 1) % n];
  const b = gallop[index];
  const c = gallop[(index + 1) % n];
  const d = gallop[(index + 2) % n];
  const pair = (key: keyof GallopBeat) => {
    const low = b[key],
      high = c[key];
    return (
      0.5 *
      (2 * low +
        (-a[key] + high) * t +
        (2 * a[key] - 5 * low + 4 * high - d[key]) * t * t +
        (-a[key] + 3 * low - 3 * high + d[key]) * t * t * t)
    );
  };
  return {
    foreHip: pair('foreHip'),
    foreKnee: Math.min(0, pair('foreKnee')),
    hindHip: pair('hindHip'),
    hindKnee: Math.max(0, pair('hindKnee')),
    lift: pair('lift'),
    pitch: pair('pitch'),
    surge: pair('surge'),
  };
}

export function sleighAltitude(route: Route, distance: number, obstacles: readonly Box3[]) {
  const center = flightPose(route, distance);
  const front = flightPose(route, distance + REINDEER_OFFSET);
  const back = flightPose(route, distance - SLEIGH_OFFSET);
  const base = Math.max(center.elevation, front.elevation, back.elevation) + 26;
  let altitude = base;
  for (const box of obstacles) {
    const dx = Math.max(0, box.min.x - center.x, center.x - box.max.x);
    const dz = Math.max(0, box.min.z - center.z, center.z - box.max.z);
    // Start climbing ahead of the leading reindeer, and leave room for the
    // runners to pitch and bank without grazing the tunnel or bridge.
    const lift = smooth((111 - Math.hypot(dx, dz)) / 50);
    altitude = Math.max(altitude, base + Math.max(0, box.max.y + 16 - base) * lift);
  }
  return altitude;
}

function turnAttitude(route: Route, distance: number) {
  const back = flightPose(route, distance - 12);
  const next = flightPose(route, distance + 12);
  const heading = Math.atan2(next.z - back.z, next.x - back.x);
  const bank = 0.15 * Math.tanh(3.5 * Math.sin(next.heading - back.heading));
  return { heading, bank };
}

export function animateSantaFlight(
  engine: Group,
  rig: Group,
  route: Route,
  distance: number,
  obstacles: readonly Box3[],
  reduced = false,
) {
  const center = flightPose(route, distance);
  engine.position.set(center.x, 0, center.z);
  engine.rotation.set(0, 0, 0);
  // Whole counts on a circuit keep both the gait and the glide continuous
  // across lap boundaries, and distance keeps a paused sleigh properly still.
  const cycle = (distance / route.length) * Math.max(1, Math.round(route.length / 25));
  const glide = (distance / route.length) * TAU * Math.max(1, Math.round(route.length / 144));
  const base = sleighAltitude(route, distance, obstacles);
  const altitude = base + (reduced ? 0 : 2.6 * Math.sin(glide));
  const climb = reduced
    ? 0
    : 0.16 *
      Math.tanh(
        (sleighAltitude(route, distance + 10, obstacles) -
          sleighAltitude(route, distance - 10, obstacles)) /
          7,
      );
  const sleighTravel = distance - SLEIGH_OFFSET;
  const rear = flightPose(route, sleighTravel);
  const rearAttitude = turnAttitude(route, sleighTravel);
  const sleigh = rig.getObjectByName('sleigh')!;
  sleigh.position.set(
    rear.x - center.x,
    altitude + (reduced ? 0 : 1.6 * Math.sin(glide - 0.45) + 0.42 * Math.sin(cycle * TAU - 1.4)),
    rear.z - center.z,
  );
  sleigh.rotation.order = 'YXZ';
  sleigh.rotation.set(
    reduced ? 0 : rearAttitude.bank,
    -rearAttitude.heading,
    reduced ? 0 : climb + 0.06 * Math.sin(glide + 1.1),
  );

  const santa = sleigh.getObjectByName('santa-head')!;
  santa.rotation.set(
    reduced ? 0 : -rearAttitude.bank * 0.35,
    reduced ? 0 : 0.085 * Math.sin(glide * 2 - 0.3),
    reduced ? 0 : -0.065 * Math.sin(glide + 0.7) - climb * 0.22,
  );
  for (const side of [-1, 1]) {
    const deer = rig.getObjectByName('deer-' + side)!;
    const deerCycle = cycle + side * 0.09;
    const beat = gallopPose(deerCycle);
    const frontTravel = distance + REINDEER_OFFSET + side * 2.4 + (reduced ? 0 : beat.surge);
    const front = flightPose(route, frontTravel);
    const attitude = turnAttitude(route, frontTravel);
    const point = transformPose(front, { x: 0, z: side * REINDEER_SPACING, heading: 0 });
    deer.position.set(
      point.x - center.x,
      altitude + 3.5 + (reduced ? 0 : beat.lift),
      point.z - center.z,
    );
    deer.rotation.order = 'YXZ';
    deer.rotation.set(
      reduced ? 0 : attitude.bank,
      -attitude.heading,
      reduced ? 0 : beat.pitch + climb * 0.85,
    );

    // The little head, ears and tail follow the leap with a slight delay.
    const follow = deerCycle * TAU;
    const head = deer.getObjectByName('deer-head')!;
    head.rotation.set(
      reduced ? 0 : -attitude.bank * 0.25,
      0,
      reduced ? 0 : -beat.pitch * 0.62 + 0.06 * Math.sin(follow - 0.7),
    );
    const tail = deer.getObjectByName('deer-tail')!;
    tail.rotation.set(
      0,
      reduced ? 0 : 0.12 * Math.sin(follow - 1),
      reduced ? 0 : 0.19 * Math.sin(follow - 0.9),
    );
    for (const earSide of [-1, 1]) {
      const ear = head.getObjectByName('deer-ear-' + earSide)!;
      ear.rotation.set(
        earSide * 0.38 + (reduced ? 0 : earSide * 0.09 * Math.sin(follow - 0.8)),
        -earSide * 0.73,
        reduced ? 0 : 0.1 * Math.sin(follow - 0.55 + earSide * 0.4),
      );
    }

    for (let index = 0; index < 4; index++) {
      const hip = deer.getObjectByName('leg-' + index)!;
      const knee = hip.getObjectByName('knee')!;
      const fore = index < 2;
      // Each pair leads with one hoof; the hinds push slightly before the front.
      const leg = gallopPose(deerCycle + (index % 2 === 0 ? -0.032 : 0.032) + (fore ? 0 : 0.025));
      hip.rotation.z = reduced ? 0 : fore ? leg.foreHip : leg.hindHip;
      knee.rotation.z = reduced ? 0 : fore ? leg.foreKnee : leg.hindKnee;
    }

    // Santa's arms respond to the pull, and the reins follow the actual glove.
    const arm = sleigh.getObjectByName('santa-arm-' + side)!;
    arm.rotation.set(
      0,
      reduced ? 0 : side * attitude.bank * 0.12,
      reduced ? 0 : 0.032 * Math.sin(follow - 0.8) - climb * 0.12,
    );
  }
  updateSleighReins(rig, reduced ? undefined : cycle * TAU);
}

/** Consolidate rigid color regions on the scene clone only. Limb, head and ear pivots and
 * the seven moving segments of each rein remain independent. Printing still
 * uses the unmerged catalog recipe, whose overlapping solids are unioned. */
export function optimizeSantaFlight(rig: Group) {
  const owned: BufferGeometry[] = [];
  for (const name of ['sleigh', 'deer--1', 'deer-1']) {
    const body = rig.getObjectByName(name)!;
    const regions: Group[] = [];
    body.traverse((part) => {
      if (part instanceof Group) regions.push(part);
    });
    for (const region of regions) {
      const parts = region.children;
      const first = parts[0];
      if (parts.length < 2 || !(first instanceof Mesh)) continue;
      if (!parts.every((part) => part instanceof Mesh && part.material === first.material))
        continue;
      const geometry = parts.map((part) => {
        const mesh = part as Mesh;
        mesh.updateMatrix();
        const copy = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        copy.applyMatrix4(mesh.matrix);
        return copy;
      });
      const merged = mergeGeometries(geometry);
      geometry.forEach((part) => part.dispose());
      if (!merged) continue;
      owned.push(merged);
      const mesh = new Mesh(merged, first.material);
      mesh.castShadow = mesh.receiveShadow = true;
      region.clear();
      region.add(mesh);
    }
  }
  return () => owned.forEach((geometry) => geometry.dispose());
}
