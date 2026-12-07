import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
  type OrthographicCamera,
} from 'three';
import { connectorContour } from '../track/dimensions';
import { advance, sampleTrack, trackLength, transformPose, type Pose } from '../track/path';
import { capKinds, placementStart, type TrackEnd } from '../world/placement';
import type { Route } from '../world/layout';
import { trackThumbnailAngle } from './thumbnails';

type Point = { x: number; y: number };

const buttonHalfWidth = 49;
const buttonHalfHeight = 41;
const buttonGap = 9;
const capClearance = 29;
const rotations = Array.from({ length: 24 }, (_, i) => {
  const offset = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
  const angle = (Math.PI * offset) / 12;
  return { cosine: Math.cos(angle), sine: Math.sin(angle), cost: (1 - Math.cos(angle)) * 145 };
});
const fanShapes = [
  { reach: 145, spread: 112, bend: 32, penalty: 0 },
  { reach: 145, spread: 144, bend: 20, penalty: 8 },
  { reach: 93, spread: 110, bend: 12, penalty: 15 },
];

function fitFan(origin: Point, forward: Point, sides: number[], width: number, height: number) {
  const edges = {
    left: buttonHalfWidth + 12,
    right: width - buttonHalfWidth - 12,
    top: 88 + buttonHalfHeight,
    bottom: height - 122 - buttonHalfHeight,
  };
  const directions = rotations.map(({ cosine, sine, cost }) => ({
    x: forward.x * cosine - forward.y * sine,
    y: forward.y * cosine + forward.x * sine,
    cost,
  }));
  // A level row uses the least vertical room in short desktop windows.
  directions.push({ x: 0, y: -1, cost: (1 + forward.y) * 145 });
  directions.push({ x: 0, y: 1, cost: (1 - forward.y) * 145 });
  directions.sort((a, b) => a.cost - b.cost);
  let best: Point[] = [];
  let bestScore = Infinity;
  for (const { x, y, cost } of directions) {
    if (cost >= bestScore) break;
    for (const { reach, spread, bend, penalty } of fanShapes) {
      if (cost + penalty >= bestScore) break;
      const centers = sides.map((side) => {
        const d = reach - Math.abs(side) * bend;
        return { x: origin.x + d * x - side * spread * y, y: origin.y + d * y + side * spread * x };
      });
      const touches = (a: Point, b: Point, w: number, h: number) =>
        Math.abs(a.x - b.x) < w && Math.abs(a.y - b.y) < h;
      if (
        centers.some((a, i) =>
          centers
            .slice(i + 1)
            .some((b) =>
              touches(a, b, buttonHalfWidth * 2 + buttonGap, buttonHalfHeight * 2 + buttonGap),
            ),
        )
      )
        continue;

      const minX = edges.left - Math.min(...centers.map((p) => p.x));
      const maxX = edges.right - Math.max(...centers.map((p) => p.x));
      const minY = edges.top - Math.min(...centers.map((p) => p.y));
      const maxY = edges.bottom - Math.max(...centers.map((p) => p.y));
      if (minX > maxX || minY > maxY) continue;
      const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max);

      // Try the closest fit and the offsets where a button clears the active cap.
      const offsetsX = [0];
      const offsetsY = [0];
      for (const p of centers) {
        offsetsX.push(
          origin.x - p.x - buttonHalfWidth - capClearance,
          origin.x - p.x + buttonHalfWidth + capClearance,
        );
        offsetsY.push(
          origin.y - p.y - buttonHalfHeight - capClearance,
          origin.y - p.y + buttonHalfHeight + capClearance,
        );
      }
      for (const offsetX of offsetsX) {
        const dx = clamp(offsetX, minX, maxX);
        for (const offsetY of offsetsY) {
          const dy = clamp(offsetY, minY, maxY);
          const score = Math.hypot(dx, dy) + cost + penalty;
          if (score >= bestScore) continue;
          const placed = centers.map((p) => ({ x: p.x + dx, y: p.y + dy }));
          if (
            placed.some((p) =>
              touches(p, origin, buttonHalfWidth + capClearance, buttonHalfHeight + capClearance),
            )
          )
            continue;
          best = placed;
          bestScore = score;
        }
      }
    }
  }
  return best;
}

export function capFan(
  route: Route,
  end: TrackEnd,
  position: Vector3,
  camera: OrthographicCamera,
  width: number,
  height: number,
) {
  const point = new Vector3();
  const project = ({ x, z }: Pick<Pose, 'x' | 'z'>) => {
    point.set(x, position.y, z).project(camera);
    return { x: ((1 + point.x) * width) / 2, y: ((1 - point.y) * height) / 2 };
  };
  const origin = project({ x: position.x, z: position.z });
  const choices = capKinds(route, end).map((kind) => {
    const start = placementStart(route, kind, end);
    const from = project(start);
    const to = project(advance(start, kind));
    const s = trackLength(kind) * (end === 'exit' ? 0.86 : 0.14);
    const tip = project(transformPose(start, sampleTrack(kind, s)));
    const angle = Math.atan2(to.y - from.y, to.x - from.x) - trackThumbnailAngle(kind);
    return { kind, x: tip.x - origin.x, y: tip.y - origin.y, angle: (angle * 180) / Math.PI };
  });
  const straight = choices.find(({ kind }) => kind === 'straight') ?? choices[0];
  const length = Math.hypot(straight.x, straight.y) || 1;
  const forward = { x: straight.x / length, y: straight.y / length };
  const sides = choices.map(({ kind, x, y }, index) =>
    straight.kind !== 'straight'
      ? index - 1
      : kind === 'straight'
        ? 0
        : Math.sign(forward.x * y - forward.y * x),
  );
  const centers =
    width > 600
      ? fitFan(origin, forward, sides, width, height)
      : choices.map(({ x, y }) => ({ x: origin.x + x, y: origin.y + y }));
  return centers.map(({ x, y }, i) => {
    const { kind, angle } = choices[i];
    return { kind, x, y, angle };
  });
}

// The mating parts share a center. Outlining both actual contours keeps the
// tongue and recess distinct, including when a piece snaps at both ends.
function trace(entrance: boolean, halfWidth: number) {
  const points = connectorContour(entrance);
  const corners: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const [x0, z0] = points[i - 1];
    const [x1, z1] = points[i];
    const length = Math.hypot(x1 - x0, z1 - z0);
    const x = ((z0 - z1) * halfWidth) / length;
    const z = ((x1 - x0) * halfWidth) / length;
    corners.push(
      x0 - x,
      0,
      z0 - z,
      x0 + x,
      0,
      z0 + z,
      x1 - x,
      0,
      z1 - z,
      x1 - x,
      0,
      z1 - z,
      x0 + x,
      0,
      z0 + z,
      x1 + x,
      0,
      z1 + z,
    );
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(corners, 3));
}

export function createSnapFeedback(invalidate: () => void) {
  const group = new Group();
  const socket = trace(true, 0.57);
  const tongue = trace(false, 0.23);
  const mint = new MeshBasicMaterial({
    color: 0x23ae86,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const cream = new MeshBasicMaterial({
    color: 0xe7fff1,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const markers = Array.from({ length: 2 }, () => {
    const marker = new Group();
    const outline = new Mesh(socket, mint);
    const tab = new Mesh(tongue, cream);
    tab.position.y = 0.045;
    marker.add(outline, tab);
    marker.visible = false;
    group.add(marker);
    return marker;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let committed = false;
  type MarkerPose = Pose & { elevation: number };
  let prior: readonly MarkerPose[] = [];

  function show(poses: readonly MarkerPose[], height: number) {
    if (
      poses.length === prior.length &&
      poses.every(
        (pose, i) =>
          pose.x === prior[i].x &&
          pose.z === prior[i].z &&
          pose.heading === prior[i].heading &&
          pose.elevation === prior[i].elevation,
      )
    )
      return;
    prior = poses;
    for (const [i, marker] of markers.entries()) {
      const pose = poses[i];
      marker.visible = Boolean(pose);
      if (pose) {
        marker.position.set(pose.x, height + pose.elevation, pose.z);
        marker.rotation.y = -pose.heading;
      }
    }
    invalidate();
  }

  return {
    group,
    preview(poses: readonly MarkerPose[], height: number) {
      if (committed && !poses.length) return;
      clearTimeout(timer);
      committed = false;
      show(poses, height);
    },
    flash(poses: readonly MarkerPose[], height: number) {
      const joins = poses.length ? poses : prior;
      if (!joins.length) return;
      clearTimeout(timer);
      committed = true;
      show(joins, height);
      // A brief steady signal keeps the confirmation readable without motion.
      timer = setTimeout(() => {
        committed = false;
        show([], height);
      }, 360);
    },
    dispose() {
      clearTimeout(timer);
      socket.dispose();
      tongue.dispose();
      mint.dispose();
      cream.dispose();
    },
  };
}
