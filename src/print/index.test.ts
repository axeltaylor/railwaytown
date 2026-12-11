import { describe, expect, it } from 'vitest';
import { Box3, BoxGeometry, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import {
  buildBus,
  buildCoach,
  buildCottage,
  buildChristmasTree,
  buildChristmasStation,
  buildChristmasPresents,
  buildCrossing,
  buildEngine,
  buildSantaSleigh,
  buildGingerbreadCottage,
  buildLoadedWagon,
  buildMilk,
  buildPasture,
  buildPond,
  buildStation,
  buildSnowman,
  buildTree,
  buildTunnel,
  buildWagon,
  buildWaterTower,
  type Palette,
} from '../art';
import { buildTrack } from '../track';
import { buildTrainWagon } from '../art/trains';
import { WAGON_KINDS } from '../world/train';
import {
  DECK_KINDS,
  HILL_APPROACHES,
  IN_PLACE_KINDS,
  endElevation,
  DECK_HEIGHT,
  TRACK_VARIANTS,
  VALLEY_KINDS,
  isCurve,
  trackShape,
  trackLength,
  sampleTrack,
  transformPose,
  TURN_RADIUS,
} from '../track/path';
import { HALF_WIDTH, VALLEY_HALF_WIDTH } from '../track/dimensions';
import { makeSTL } from './index';

const wood = new MeshStandardMaterial();
const palette = new Proxy({}, { get: () => wood }) as Palette;

async function inspect(stl: Blob) {
  expect(stl.type).toBe('model/stl');
  const data = new DataView(await stl.arrayBuffer());
  const count = data.getUint32(80, true);
  expect(count).toBeGreaterThan(0);
  expect(data.byteLength).toBe(84 + count * 50);

  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  const cross = new Vector3();
  const edges = new Map<string, { count: number; direction: number }>();
  let volume = 0;
  let minimumArea = Infinity;
  for (let i = 0; i < count; i++) {
    const offset = 84 + 50 * i + 12;
    const vertices = [0, 12, 24].map(
      (bytes) =>
        new Vector3(
          data.getFloat32(offset + bytes, true),
          data.getFloat32(offset + bytes + 4, true),
          data.getFloat32(offset + bytes + 8, true),
        ),
    );
    const [a, b, c] = vertices;
    volume += a.dot(cross.crossVectors(b, c)) / 6;
    minimumArea = Math.min(
      minimumArea,
      cross.crossVectors(b.clone().sub(a), c.clone().sub(a)).length(),
    );
    for (const p of vertices) {
      min.min(p);
      max.max(p);
    }
    const keys = vertices.map((vertex) => vertex.toArray().join(','));
    for (let v = 0; v < 3; v++) {
      const from = keys[v];
      const to = keys[(v + 1) % 3];
      const forward = from < to;
      const key = forward ? `${from}/${to}` : `${to}/${from}`;
      const edge = edges.get(key) ?? { count: 0, direction: 0 };
      edge.count++;
      edge.direction += forward ? 1 : -1;
      edges.set(key, edge);
    }
  }
  expect(min.z).toBe(0);
  expect(volume).toBeGreaterThan(0);
  expect(minimumArea).toBeGreaterThan(0);
  expect(
    [...edges.values()].filter((edge) => edge.count !== 2 || edge.direction !== 0),
  ).toHaveLength(0);
  return { size: max.sub(min), volume };
}

describe('STL export', () => {
  it('exports routed track in millimeters with the base flat on Z = 0', async () => {
    const model = buildTrack('straight', 'classic', palette);
    const { size } = await inspect(await makeSTL(model));
    expect(size.toArray()).toEqual([expect.closeTo(153.3, 5), 40, 10]);
  });

  it('unions overlapping boxes and preserves model transforms without mutating them', async () => {
    const model = new Group();
    model.position.y = -4;
    const block = new Mesh(new BoxGeometry(10, 5, 6), wood);
    const extension = block.clone();
    extension.position.x = 5;
    model.add(block, extension);
    const { size, volume } = await inspect(await makeSTL(model));
    expect(size.toArray()).toEqual([15, 6, 5]);
    expect(volume).toBeCloseTo(450);
    expect(model.position.y).toBe(-4);
    expect(extension.matrix.elements[12]).toBe(0);
  });

  it('prints a proper runner sleigh and both separate reindeer joined by reins', async () => {
    const colors = new Map<string, MeshStandardMaterial>();
    const materials = new Proxy(
      {},
      {
        get: (_target, key: string) => {
          if (!colors.has(key)) colors.set(key, new MeshStandardMaterial());
          return colors.get(key);
        },
      },
    ) as Palette;
    const sleigh = buildSantaSleigh(materials);
    for (const name of ['sleigh', 'deer--1', 'deer-1', 'reins--1', 'reins-1']) {
      expect(sleigh.getObjectByName(name)).toBeDefined();
    }
    const used = new Set();
    sleigh.traverse((node) => {
      if (node instanceof Mesh) {
        used.add(node.material);
        expect(node.geometry.hasAttribute('color')).toBe(false);
      }
    });
    expect(used.size).toBe(4);
    const bounds = new Box3().setFromObject(sleigh, true);
    expect(bounds.min.y).toBeCloseTo(0, 1);
    expect(bounds.max.x - bounds.min.x).toBeGreaterThan(100);
    expect(bounds.max.z - bounds.min.z).toBeLessThan(45);
    expect(bounds.max.y).toBeLessThan(56);
    expect((await inspect(await makeSTL(sleigh))).size.toArray()).toEqual([
      expect.closeTo(bounds.max.x - bounds.min.x, 3),
      expect.closeTo(bounds.max.z - bounds.min.z, 3),
      expect.closeTo(bounds.max.y - bounds.min.y, 3),
    ]);
  });

  it('keeps the cottage inside its placement footprint with four solid color regions', async () => {
    const colors = new Map([
      ['snow', new MeshStandardMaterial({ color: 0xfff1de })],
      ['roof', new MeshStandardMaterial({ color: 0xc73f35 })],
      ['darkWood', new MeshStandardMaterial({ color: 0x6a462d })],
      ['blue', new MeshStandardMaterial({ color: 0x66aabb })],
    ]);
    const cottage = buildCottage(Object.fromEntries(colors) as Palette);
    expect(cottage.children.map((region) => region.name)).toEqual([
      'Cream walls',
      'Red roof',
      'Brown door',
      'Blue windows',
    ]);
    for (const [i, region] of cottage.children.entries()) {
      region.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        expect(node.material).toBe([...colors.values()][i]);
        expect(node.geometry.hasAttribute('color')).toBe(false);
      });
    }
    const bounds = new Box3().setFromObject(cottage);
    expect(bounds.min.x).toBeGreaterThanOrEqual(-27.2);
    expect(bounds.max.x).toBeLessThanOrEqual(27.2);
    expect(bounds.min.z).toBeGreaterThanOrEqual(-20);
    expect(bounds.max.z).toBeLessThanOrEqual(20);
    expect(bounds.min.y).toBeCloseTo(0);
    const { size } = await inspect(await makeSTL(cottage));
    expect(size.toArray()).toEqual([
      expect.closeTo(bounds.max.x - bounds.min.x, 4),
      expect.closeTo(bounds.max.z - bounds.min.z, 4),
      expect.closeTo(bounds.max.y, 4),
    ]);
  });

  it.each([
    ['Christmas tree', buildChristmasTree, 75, 75, 130],
    ['Christmas station', buildChristmasStation, 117, 62, 71],
    ['Christmas presents', buildChristmasPresents, 48, 34, 31],
    ['Snowman', buildSnowman, 34, 38, 54],
    ['Gingerbread cottage', buildGingerbreadCottage, 54.4, 42, 54],
  ] as const)(
    'prints a connected %s with four named color regions',
    async (name, build, w, d, h) => {
      const colors = new Map<string, MeshStandardMaterial>();
      const materials = new Proxy(
        {},
        {
          get: (_target, key: string) => {
            if (!colors.has(key)) colors.set(key, new MeshStandardMaterial());
            return colors.get(key);
          },
        },
      ) as Palette;
      const model = build(materials);
      expect(model.name).toBe(name);
      expect(model.children).toHaveLength(4);
      expect(new Set(model.children.map((group) => group.name)).size).toBe(4);
      const used = new Set();
      for (const group of model.children) {
        const regionMaterials = new Set();
        group.traverse((node) => {
          if (node instanceof Mesh) {
            regionMaterials.add(node.material);
            expect(node.geometry.hasAttribute('color')).toBe(false);
          }
        });
        expect(regionMaterials.size).toBe(1);
        for (const material of regionMaterials) used.add(material);
      }
      expect(used.size).toBe(4);
      const bounds = new Box3().setFromObject(model);
      expect(bounds.min.x).toBeGreaterThanOrEqual(-w / 2 - 0.001);
      expect(bounds.max.x).toBeLessThanOrEqual(w / 2 + 0.001);
      expect(bounds.min.z).toBeGreaterThanOrEqual(-d / 2 - 0.001);
      expect(bounds.max.z).toBeLessThanOrEqual(d / 2 + 0.001);
      expect(bounds.min.y).toBeCloseTo(0);
      expect(bounds.max.y).toBeLessThan(h);
      if (name === 'Christmas tree') expect(bounds.max.y).toBeGreaterThan(120);
      const { size } = await inspect(await makeSTL(model));
      expect(size.toArray()).toEqual([
        expect.closeTo(bounds.max.x - bounds.min.x, 3),
        expect.closeTo(bounds.max.z - bounds.min.z, 3),
        expect.closeTo(bounds.max.y, 3),
      ]);
    },
  );

  it.each(['straight', 'left', 'right'] as const)(
    'prints Christmas %s with unobstructed wheel grooves',
    async (kind) => {
      const track = buildTrack(kind, 'christmas', palette);
      track.updateMatrixWorld(true);
      for (let fraction = 0.05; fraction < 1; fraction += 0.05) {
        const pose = sampleTrack(kind, fraction * trackLength(kind));
        for (const z of [-11.5, 11.5]) {
          const point = transformPose(pose, { x: 0, z, heading: 0 });
          const ray = new Raycaster(new Vector3(point.x, 100, point.z), new Vector3(0, -1, 0));
          expect(ray.intersectObject(track, true)[0]?.point.y).toBeCloseTo(6.8, 1);
        }
      }
      await inspect(await makeSTL(track));
    },
  );

  it('leaves room for the original track, engine, coach and loaded wagon through the tunnel', () => {
    const tunnel = buildTunnel(palette);
    tunnel.updateMatrixWorld(true);
    const height =
      6.8 +
      Math.max(
        ...[buildEngine, buildCoach, buildLoadedWagon].map(
          (build) => new Box3().setFromObject(build(palette)).max.y,
        ),
      );
    const right = new Vector3(1, 0, 0);
    for (const z of [-HALF_WIDTH, 0, HALF_WIDTH]) {
      for (let y = 0.1; y <= height + 1; y += 0.5) {
        const ray = new Raycaster(new Vector3(-50, y, z), right);
        expect(ray.intersectObject(tunnel, true)).toHaveLength(0);
      }
    }
  });

  for (const kind of DECK_KINDS) {
    it(`clears the lower train and keeps both upper wheel channels on the ${kind}`, () => {
      const model = buildTrack(kind, 'classic', palette);
      model.updateMatrixWorld(true);
      const height =
        6.8 +
        Math.max(
          ...[buildEngine, buildCoach, buildLoadedWagon].map(
            (build) => new Box3().setFromObject(build(palette)).max.y,
          ),
        );
      for (const lateral of [-HALF_WIDTH, 0, HALF_WIDTH]) {
        for (let y = 0.1; y < height + 1; y += 0.5) {
          expect(
            new Raycaster(new Vector3(70 + lateral, y, -80), new Vector3(0, 0, 1)).intersectObject(
              model,
              true,
            ),
          ).toHaveLength(0);
        }
      }
      for (const z of [-11.5, 11.5]) {
        expect(
          new Raycaster(new Vector3(70, 100, z), new Vector3(0, -1, 0)).intersectObject(
            model,
            true,
          )[0].point.y,
        ).toBeCloseTo(DECK_HEIGHT + 6.8);
      }
    });
  }

  for (const kind of [
    ...DECK_KINDS,
    ...HILL_APPROACHES,
    ...IN_PLACE_KINDS,
    'ramp-up',
    'ramp-down',
  ] as const) {
    for (const variant of TRACK_VARIANTS) {
      it(`prints the ${variant} ${kind} base-down as a watertight piece`, async () => {
        const { size } = await inspect(await makeSTL(buildTrack(kind, variant, palette)));
        expect(size.z).toBeGreaterThanOrEqual(
          Math.max(endElevation(kind, 'start'), endElevation(kind, 'exit')) + 10,
        );
      });
    }
  }

  it('retains the straight wheel channels through the crossing road', () => {
    const crossing = buildCrossing(palette, 'meadow');
    crossing.updateMatrixWorld(true);
    for (const x of [59, 70, 81]) {
      for (const z of [-11.5, 11.5]) {
        const ray = new Raycaster(new Vector3(x, 50, z), new Vector3(0, -1, 0));
        expect(ray.intersectObject(crossing, true)[0]?.point.y).toBeCloseTo(6.8);
      }
    }
  });

  for (const kind of VALLEY_KINDS) {
    for (const variant of TRACK_VARIANTS) {
      it(`prints a ${variant} ${kind} with both ridges, unchanged grooves and a clear passage`, async () => {
        const model = buildTrack(kind, variant, palette);
        model.updateMatrixWorld(true);
        const { size } = await inspect(await makeSTL(model));
        if (kind === 'valley') {
          expect(size.x).toBeCloseTo(153.3);
          expect(size.y).toBe(2 * VALLEY_HALF_WIDTH);
        }
        expect(size.z).toBeGreaterThan(50);
        const geometry = (model.children[0] as Mesh).geometry;
        const points = geometry.getAttribute('position');
        const direction = trackShape(kind) === 'right' ? 1 : -1;
        for (const side of [-1, 1]) {
          let peak = 0;
          for (let i = 0; i < points.count; i++) {
            const x = points.getX(i);
            const z = points.getZ(i);
            const lateral =
              side *
              (isCurve(kind)
                ? direction * (TURN_RADIUS - Math.hypot(x, TURN_RADIUS - direction * z))
                : z);
            const height = points.getY(i);
            if (lateral > HALF_WIDTH) peak = Math.max(peak, height);
            // The mountain must not overhang the original train clearance.
            if (Math.abs(lateral) <= HALF_WIDTH) expect(height).toBeLessThan(14);
          }
          expect(peak).toBeGreaterThan(35);
        }
        for (const fraction of [0.01, 0.125, 0.25, 0.5, 0.75, 0.875, 0.99]) {
          const pose = sampleTrack(kind, fraction * trackLength(kind));
          for (const z of [-11.5, 11.5]) {
            const point = transformPose(pose, { x: 0, z, heading: 0 });
            const ray = new Raycaster(new Vector3(point.x, 100, point.z), new Vector3(0, -1, 0));
            expect(ray.intersectObject(model, true)[0]?.point.y).toBeCloseTo(6.8, 1);
          }
        }
      });
    }
  }

  for (const kind of WAGON_KINDS) {
    for (const loaded of [false, true]) {
      it(`exports a connected ${loaded ? 'loaded' : 'empty'} ${kind} within the track clearance`, async () => {
        const model = buildTrainWagon(palette, kind, 'blue', loaded);
        const bounds = new Box3().setFromObject(model);
        expect(bounds.max.y).toBeLessThanOrEqual(44);
        expect(bounds.max.z).toBeLessThanOrEqual(15);
        expect(bounds.min.z).toBeGreaterThanOrEqual(-15);
        await inspect(await makeSTL(model));
      });
    }
  }

  for (const [name, build] of [
    ['tree', buildTree],
    ['engine', buildEngine],
    ['coach', buildCoach],
    ['station', buildStation],
    ['pond', buildPond],
    ['pasture', buildPasture],
    ['water tower', buildWaterTower],
    ['tunnel', buildTunnel],
    ['road crossing', buildCrossing],
    ['meadow road crossing', (palette: Palette) => buildCrossing(palette, 'meadow')],
    ['alpine road crossing', (palette: Palette) => buildCrossing(palette, 'alpine')],
    ['winter road crossing', (palette: Palette) => buildCrossing(palette, 'winter')],
    ['Christmas road crossing', (palette: Palette) => buildCrossing(palette, 'christmas')],
    ['bus', buildBus],
    ['wagon', buildWagon],
    ['loaded wagon', buildLoadedWagon],
    ['milk churn', buildMilk],
  ] as const) {
    it(`exports a watertight ${name}`, async () => {
      await inspect(await makeSTL(build(palette)));
    });
  }
});
