import { describe, expect, it } from 'vitest';
import { Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import {
  advance,
  buildTrack,
  sampleTrack,
  trackLength,
  transformPose,
  TRACK_KINDS,
  TRACK_VARIANTS,
} from './index';

import {
  endElevation,
  isDeck,
  isValley,
  trackElevation,
  DECK_HEIGHT,
  VALLEY_KINDS,
  trackShape,
} from './path';

const material = new MeshStandardMaterial();
const materials = {
  wood: material,
  leaf: material,
  petal: material,
  gold: material,
  stone: material,
  snow: material,
  christmasGreen: material,
  red: material,
  mountain: material,
};
const origin = { x: 0, z: 0, heading: 0 };

describe('track snapping and sampling', () => {
  it.each(VALLEY_KINDS)('%s keeps the matching ordinary route and level connectors', (kind) => {
    const plain = trackShape(kind);
    expect(trackLength(kind)).toBe(trackLength(plain));
    expect(advance(origin, kind)).toEqual(advance(origin, plain));
    expect(endElevation(kind, 'start')).toBe(0);
    expect(endElevation(kind, 'exit')).toBe(0);
  });

  it('places quarter turns at their exact terminal position and tangent', () => {
    for (const [kind, sign] of [
      ['left', -1],
      ['right', 1],
    ] as const) {
      const exit = advance(origin, kind);
      expect(exit.x).toBeCloseTo(110);
      expect(exit.z).toBeCloseTo(sign * 110);
      expect(exit.heading).toBeCloseTo((sign * Math.PI) / 2);
      const before = sampleTrack(kind, trackLength(kind) - 0.001);
      expect((exit.x - before.x) / 0.001).toBeCloseTo(Math.cos(exit.heading));
      expect((exit.z - before.z) / 0.001).toBeCloseTo(Math.sin(exit.heading));
    }
  });

  it('closes a four-piece loop from an arbitrary pose', () => {
    const start = { x: 27, z: -13.6, heading: 0.34 };
    for (const kind of ['left', 'right'] as const) {
      const end = Array.from({ length: 4 }).reduce<typeof start>(
        (pose) => advance(pose, kind),
        start,
      );
      expect(end.x).toBeCloseTo(start.x);
      expect(end.z).toBeCloseTo(start.z);
      expect(Math.sin(end.heading)).toBeCloseTo(Math.sin(start.heading));
      expect(Math.cos(end.heading)).toBeCloseTo(Math.cos(start.heading));
    }
  });

  // Separate cases preserve the exhaustive pairwise assertions without making
  // the entire matrix share one timeout on slower CI workers.
  it.each(TRACK_KINDS)('leaves room around the neck and head after %s', (before) => {
    const ray = new Raycaster();
    const downward = new Vector3(0, -1, 0);
    const male = buildTrack(before, 'classic', materials);
    male.updateMatrixWorld(true);
    const joint = advance(origin, before);
    for (const after of TRACK_KINDS) {
      if (endElevation(before, 'exit') !== endElevation(after, 'start')) continue;
      const socket = buildTrack(after, 'classic', materials);
      socket.position.set(joint.x, 0, joint.z);
      socket.rotation.y = -joint.heading;
      socket.updateMatrixWorld(true);
      for (const [x, z, expected] of [
        [1, 0, 'male'],
        [8.3, 5, 'male'],
        [1, 3.3, 'gap'],
        [8.3, 5.4, 'gap'],
        [1, 3.7, 'socket'],
        [8.3, 5.9, 'socket'],
        [14.1, 0, 'socket'],
        [0, 8, 'gap'],
      ] as const) {
        const point = transformPose(joint, { x, z, heading: 0 });
        ray.set(new Vector3(point.x, endElevation(before, 'exit') + 20, point.z), downward);
        ray.far = 20;
        expect(ray.intersectObject(male).length > 0).toBe(expected === 'male');
        expect(ray.intersectObject(socket).length > 0).toBe(expected === 'socket');
      }
    }
  });

  it('keeps the wheels on the sampled running surface along uphill and downhill bends', () => {
    for (const kind of [
      'left-up',
      'right-up',
      'left-down',
      'right-down',
      'left-raised',
      'right-raised',
    ] as const) {
      const track = buildTrack(kind, 'classic', materials);
      track.updateMatrixWorld(true);
      for (const fraction of [0.2, 0.5, 0.8]) {
        const d = trackLength(kind) * fraction;
        const center = sampleTrack(kind, d);
        for (const z of [-11.5, 11.5]) {
          const point = transformPose(center, { x: 0, z, heading: 0 });
          const ray = new Raycaster(new Vector3(point.x, 100, point.z), new Vector3(0, -1, 0));
          expect(ray.intersectObject(track)[0].point.y).toBeCloseTo(
            trackElevation(kind, d) + 6.8,
            1,
          );
        }
      }
    }
  });

  it('snaps a new piece to the preceding exit and clamps sampling to the running surface', () => {
    const exit = advance({ x: 10, z: 20, heading: Math.PI / 2 }, 'straight');
    expect(exit.x).toBeCloseTo(10);
    expect(exit.z).toBeCloseTo(160);
    expect(transformPose(exit, sampleTrack('left', -1))).toEqual(exit);
    expect(sampleTrack('straight', 200)).toEqual({ x: 140, z: 0, heading: 0 });
  });
});

describe('printable track surfaces', () => {
  for (const kind of TRACK_KINDS) {
    for (const variant of TRACK_VARIANTS) {
      it(`${kind} ${variant} has a closed, consistently wound running surface`, () => {
        const track = buildTrack(kind, variant, materials);
        if (!isDeck(kind)) expect(track.children).toHaveLength(1);
        const geometry = (track.children[0] as Mesh).geometry;
        const positions = geometry.getAttribute('position');
        const index = geometry.getIndex()!;
        const vertices = Array.from({ length: positions.count }, (_, i) =>
          new Vector3().fromBufferAttribute(positions, i),
        );
        const keys = vertices.map((vertex) =>
          vertex
            .toArray()
            .map((value) => Math.round(value * 100000))
            .join(','),
        );
        const edges = new Map<string, { count: number; direction: number }>();
        const neighbors = new Map<string, Set<string>>();
        const cross = new Vector3();
        let volume = 0;
        let minimumArea = Infinity;
        for (let i = 0; i < index.count; i += 3) {
          const indices = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
          const [a, b, c] = indices.map((vertex) => vertices[vertex]);
          volume += a.dot(cross.crossVectors(b, c)) / 6;
          minimumArea = Math.min(
            minimumArea,
            cross.crossVectors(b.clone().sub(a), c.clone().sub(a)).length() / 2,
          );
          for (let side = 0; side < 3; side++) {
            const from = keys[indices[side]];
            const to = keys[indices[(side + 1) % 3]];
            const connected = neighbors.get(from) ?? new Set<string>();
            connected.add(to);
            neighbors.set(from, connected);
            const forward = from < to;
            const key = forward ? `${from}/${to}` : `${to}/${from}`;
            const edge = edges.get(key) ?? { count: 0, direction: 0 };
            edge.count++;
            edge.direction += forward ? 1 : -1;
            edges.set(key, edge);
          }
        }
        expect(
          [...edges.values()].filter((edge) => edge.count !== 2 || edge.direction !== 0),
        ).toEqual([]);
        expect(minimumArea).toBeGreaterThan(0.00001);
        expect(volume).toBeGreaterThan(50000);
        const visited = new Set([keys[0]]);
        for (const vertex of visited)
          for (const next of neighbors.get(vertex) ?? []) visited.add(next);
        expect(visited.size).toBe(neighbors.size);
        expect(geometry.boundingBox!.min.y).toBe(isDeck(kind) ? DECK_HEIGHT : 0);
        expect(geometry.boundingBox!.max.y).toBeGreaterThanOrEqual(10);
        const groupCount = {
          classic: 1,
          meadow: 4,
          alpine: 3,
          winter: 2,
          christmas: 4,
        }[variant];
        expect(geometry.groups.length).toBe(groupCount + (isValley(kind) ? 1 : 0));
      });
    }
  }
});
