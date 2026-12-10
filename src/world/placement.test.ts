import { describe, expect, it } from 'vitest';
import {
  DECK_KINDS,
  DECK_HEIGHT,
  advance,
  sampleTrack,
  trackLength,
  transformPose,
  type Pose,
} from '../track/path';
import {
  poseOnRoute,
  isLayout,
  replaceRoute,
  routesOf,
  starterLayout,
  type Layout,
} from './layout';
import {
  addBridgeRamps,
  canPlaceScenery,
  capPlacement,
  featurePlacement,
  freePlacement,
  placeTrack,
  rotateLooseTrack,
  rotateScenery,
} from './placement';

const classic = { kind: 'straight', variant: 'classic' } as const;
const meadow = { kind: 'straight', variant: 'meadow' } as const;
const start = { x: 0, z: 0, heading: 0 };
const base: Layout = { version: 1, start, segments: [classic], scenery: [] };

function straightRoute(x: number, z = 0, heading = 0, segments = [meadow]) {
  return { start: { x, z, heading }, segments };
}

function expectPose(actual: Pose, expected: Pose) {
  expect(actual.x).toBeCloseTo(expected.x);
  expect(actual.z).toBeCloseTo(expected.z);
  expect(Math.cos(actual.heading - expected.heading)).toBeCloseTo(1);
}

describe('track placement', () => {
  it('centers a loose curved piece at the cursor with the chosen entry heading', () => {
    const point = { x: 400, z: -310 };
    const heading = Math.PI / 3;
    const layout = starterLayout();
    const placement = freePlacement(routesOf(layout), 'right', point, heading);
    expect(placement).toMatchObject({ valid: true, start: { heading } });
    expect(placement.cap).toBeUndefined();
    const middle = sampleTrack('right', trackLength('right') / 2);
    expectPose(transformPose(placement.start, middle), {
      ...point,
      heading: heading + middle.heading,
    });
    const next = placeTrack(layout, routesOf(layout), 'right', placement);
    expect(next.segments).toEqual(layout.segments);
    expect(next.start).toBeUndefined();
    expect(next.tracks).toEqual([
      { start: placement.start, segments: [{ kind: 'right', variant: 'classic' }] },
    ]);
    expect(isLayout(JSON.parse(JSON.stringify(next)))).toBe(true);
  });

  it('magnets directly to a cap or by either connector when the center is far away', () => {
    const routes = routesOf(base);
    const aimed = freePlacement(routes, 'straight', { x: 4, z: 4 }, Math.PI);
    expect(aimed.cap).toEqual({ route: 0, end: 'start' });
    expectPose(advance(aimed.start, 'straight'), start);

    const prepend = freePlacement(routes, 'straight', { x: -88, z: 5 }, 0);
    expect(prepend.cap).toEqual({ route: 0, end: 'start' });
    expectPose(advance(prepend.start, 'straight'), start);

    const append = freePlacement(routes, 'straight', { x: 213, z: 15 }, 0);
    expect(append.cap).toEqual({ route: 0, end: 'exit' });
    expectPose(append.start, routes[0].exit);
    expect(freePlacement(routes, 'straight', { x: 213, z: 24 }, Math.PI / 2).cap).toBeUndefined();
  });

  it('bridges two chains even when the primary route comes after the bridge', () => {
    const tunnel = { ...meadow, feature: 'tunnel' } as const;
    const layout = replaceRoute(base, 1, straightRoute(-280, 0, 0, [tunnel]));
    const extra = straightRoute(500, 60);
    const before = replaceRoute(layout, 2, extra);
    const routes = routesOf(before);
    const placement = capPlacement(routes, 'straight', { route: 0, end: 'start' });
    expect(placement.valid).toBe(true);
    const after = placeTrack(before, routes, 'straight', placement);
    expect(after.start).toEqual(layout.tracks?.[0].start);
    expect(after.segments).toEqual([tunnel, classic, classic]);
    expect(after.tracks).toEqual([extra]);
    expectPose(routesOf(after)[0].exit, routes[0].exit);
  });

  it('closes the route being edited and leaves other routes open', () => {
    const layout = replaceRoute(base, 1, {
      start: { x: 700, z: 700, heading: 0 },
      segments: Array.from({ length: 3 }, () => ({ kind: 'right', variant: 'winter' })),
    });
    const routes = routesOf(layout);
    const placement = capPlacement(routes, 'right', { route: 1, end: 'exit' });
    expect(placement.valid).toBe(true);
    const after = placeTrack(layout, routes, 'right', placement);
    expect(routesOf(after).map((route) => route.closed)).toEqual([false, true]);
    expect(capPlacement(routesOf(after), 'straight', { route: 1, end: 'start' }).valid).toBe(false);
  });

  it('rejects a partial side overlap at an angled, unconnected joint', () => {
    const routes = routesOf(base);
    const heading = Math.PI / 3;
    function aim(entryX: number) {
      const point = transformPose({ x: entryX, z: 0, heading }, { x: 70, z: 0, heading: 0 });
      return freePlacement(routes, 'straight', point, heading);
    }
    expect(aim(145).cap).toBeUndefined();
    expect(aim(145).valid).toBe(false);
    expect(aim(170).valid).toBe(true);
    expect(capPlacement(routes, 'left', { route: 0, end: 'exit' }).valid).toBe(true);
  });

  it('rejects crossings and overlapping shoulders or exposed tongues', () => {
    const routes = routesOf(base);
    expect(freePlacement(routes, 'straight', { x: 70, z: 0 }, Math.PI / 2).valid).toBe(false);
    expect(freePlacement(routes, 'straight', { x: 70, z: 39 }, 0).valid).toBe(false);
    expect(freePlacement(routes, 'straight', { x: 70, z: 41 }, 0).valid).toBe(true);
    expect(freePlacement(routes, 'straight', { x: 151, z: 79 }, Math.PI / 2).valid).toBe(false);
    const obstacle = replaceRoute(base, 1, straightRoute(205, -50, Math.PI / 2));
    const blocked = capPlacement(routesOf(obstacle), 'straight', { route: 0, end: 'exit' });
    expect(blocked.valid).toBe(false);
    expect(placeTrack(obstacle, routesOf(obstacle), 'straight', blocked)).toBe(obstacle);
  });

  it('connects successive valleys and reserves their wider footprint for both sides', () => {
    const routes = routesOf(base);
    const placement = capPlacement(routes, 'valley', { route: 0, end: 'exit' });
    const next = placeTrack(base, routes, 'valley', placement, 'alpine');
    expect(next.segments[1]).toEqual({ kind: 'valley', variant: 'alpine' });
    expect(isLayout(JSON.parse(JSON.stringify(next)))).toBe(true);
    const expanded = routesOf(next);
    expect(capPlacement(expanded, 'valley', { route: 0, end: 'exit' }).valid).toBe(true);
    expect(capPlacement(expanded, 'left', { route: 0, end: 'exit' }).valid).toBe(true);
    for (const side of [-1, 1]) {
      expect(freePlacement(expanded, 'straight', { x: 210, z: side * 70 }, 0).valid).toBe(false);
      expect(freePlacement(expanded, 'straight', { x: 210, z: side * 85 }, 0).valid).toBe(true);
      expect(canPlaceScenery(expanded, [], { kind: 'tree', x: 210, z: side * 70 })).toBe(false);
      expect(canPlaceScenery(expanded, [], { kind: 'tree', x: 210, z: side * 85 })).toBe(true);
    }
    const blocked = { ...base, scenery: [{ kind: 'tree' as const, x: 210, z: 70 }] };
    expect(placeTrack(blocked, routesOf(blocked), 'valley', placement)).toBe(blocked);
  });

  it.each(['left-valley', 'right-valley'] as const)(
    'connects a loop of %s pieces and reserves both curved ridges',
    (kind) => {
      let layout: Layout = { ...base, segments: [{ kind, variant: 'classic' }] };
      const first = routesOf(layout);
      const middle = sampleTrack(kind, trackLength(kind) / 2);
      for (const side of [-1, 1]) {
        const blocked = transformPose(middle, { x: 0, z: side * 70, heading: 0 });
        const clear = transformPose(middle, { x: 0, z: side * 92, heading: 0 });
        expect(canPlaceScenery(first, [], { kind: 'tree', ...blocked })).toBe(false);
        expect(canPlaceScenery(first, [], { kind: 'tree', ...clear })).toBe(true);
      }
      for (let count = 1; count < 4; count++) {
        const routes = routesOf(layout);
        const placement = capPlacement(routes, kind, { route: 0, end: 'exit' });
        expect(placement.valid).toBe(true);
        layout = placeTrack(layout, routes, kind, placement);
      }
      expect(routesOf(layout)[0].closed).toBe(true);
      expect(isLayout(layout)).toBe(true);
    },
  );
});

describe('turning placed toys', () => {
  it('turns a standalone curve around its centerline midpoint and keeps its style', () => {
    const layout = replaceRoute(base, 1, {
      start: { x: 400, z: 140, heading: 0 },
      segments: [{ kind: 'right', variant: 'winter' }],
    });
    const routes = routesOf(layout);
    const turned = rotateLooseTrack(layout, routes, 1);
    const middle = sampleTrack('right', trackLength('right') / 2);
    const center = transformPose(routes[1].start, middle);
    expectPose(transformPose(turned.tracks![0].start, middle), {
      ...center,
      heading: center.heading + Math.PI / 4,
    });
    expect(turned.tracks![0].segments).toEqual(layout.tracks![0].segments);
    expect(turned.segments).toEqual(layout.segments);
    expect(rotateLooseTrack(starterLayout(), routesOf(starterLayout()), 0)).toEqual(
      starterLayout(),
    );
  });

  it('rejects turns that overlap another rail or carry a track feature', () => {
    const layout = replaceRoute(base, 1, straightRoute(0, 50));
    expect(rotateLooseTrack(layout, routesOf(layout), 1)).toBe(layout);
    const equipped: Layout = { ...base, segments: [{ ...classic, feature: 'crossing' }] };
    expect(rotateLooseTrack(equipped, routesOf(equipped), 0)).toBe(equipped);
  });

  it('uses the turned scenery footprint to check clearance', () => {
    const layout: Layout = { ...base, scenery: [{ kind: 'pasture', x: 70, z: 52 }] };
    const routes = routesOf(layout);
    expect(canPlaceScenery(routes, [], layout.scenery[0])).toBe(true);
    expect(rotateScenery(layout, routes, 0)).toBe(layout);

    const clear: Layout = { ...base, scenery: [{ kind: 'pasture', x: 70, z: 90 }] };
    expect(rotateScenery(clear, routes, 0).scenery).toEqual([
      { kind: 'pasture', x: 70, z: 90, heading: Math.PI / 4 },
    ]);
  });
});

describe('new toy footprints', () => {
  it('keeps the giant Christmas tree and other festive props away from the rails', () => {
    const routes = routesOf(base);
    for (const [kind, halfZ] of [
      ['christmas-tree', 37.5],
      ['christmas-presents', 17],
      ['snowman', 19],
      ['gingerbread-cottage', 21],
    ] as const) {
      const prop = { kind, x: 70, z: 20 + halfZ - 1 };
      expect(canPlaceScenery(routes, [], prop)).toBe(false);
      expect(canPlaceScenery(routes, [], { ...prop, z: prop.z + 2 })).toBe(true);
    }
  });

  it('keeps the Christmas station roof and boarding step clear of the rails', () => {
    const routes = routesOf(base);
    const station = { kind: 'christmas-station', x: 70, z: -52 } as const;
    expect(canPlaceScenery(routes, [], station)).toBe(true);
    expect(canPlaceScenery(routes, [], { ...station, z: -49 })).toBe(false);
    expect(canPlaceScenery(routes, [], { ...station, z: 44 })).toBe(false);
    expect(canPlaceScenery(routes, [], { ...station, z: 46 })).toBe(true);
    expect(canPlaceScenery(routes, [station], { ...station, x: 185 })).toBe(false);
  });

  it('keeps the cottage roof clear of the rails and neighboring toys, including when turned', () => {
    const routes = routesOf(base);
    const cottage = { kind: 'cottage', x: 70, z: 44 } as const;
    expect(canPlaceScenery(routes, [], cottage)).toBe(true);
    expect(canPlaceScenery(routes, [], { ...cottage, z: 39 })).toBe(false);
    expect(canPlaceScenery(routes, [], { ...cottage, heading: Math.PI / 2 })).toBe(false);
    expect(canPlaceScenery(routes, [cottage], { ...cottage, x: 120 })).toBe(false);
    expect(canPlaceScenery(routes, [cottage], { ...cottage, x: 130 })).toBe(true);
  });

  it('snaps to a rotated straight and checks clearance on both sides', () => {
    const route = straightRoute(120, 0, Math.PI / 2);
    const routes = routesOf({ ...base, ...route });
    expect(featurePlacement(routes, [], 'tunnel', { x: 113, z: 105 })).toMatchObject({
      route: 0,
      index: 0,
      valid: true,
    });
    const pond = { kind: 'pond', x: 45, z: 70 } as const;
    expect(featurePlacement(routes, [pond], 'tunnel', { x: 120, z: 70 })?.valid).toBe(true);
    expect(featurePlacement(routes, [pond], 'crossing', { x: 120, z: 70 })?.valid).toBe(false);
    expect(featurePlacement(routes, [], 'crossing', { x: 195, z: 70 })).toBeUndefined();
  });

  it('rejects a second accessory and keeps a crossing road clear of new props and track', () => {
    const routes = routesOf({ ...base, segments: [{ ...classic, feature: 'crossing' }] });
    expect(featurePlacement(routes, [], 'tunnel', { x: 70, z: 0 })?.valid).toBe(false);
    expect(canPlaceScenery(routes, [], { kind: 'water-tower', x: 70, z: 65 })).toBe(false);
    expect(canPlaceScenery(routes, [], { kind: 'water-tower', x: 70, z: 90 })).toBe(true);
    expect(freePlacement(routes, 'straight', { x: 70, z: -64 }, 0).valid).toBe(false);
    expect(freePlacement(routes, 'straight', { x: 70, z: -85 }, 0).valid).toBe(true);
  });
});

describe('editing saved track chains', () => {
  it('promotes an additional route when removing the first and preserves a final route', () => {
    const additional = straightRoute(400);
    const layout = replaceRoute(base, 1, additional);
    const promoted = replaceRoute(layout, 0, null);
    expect(promoted).toEqual({ ...base, ...additional });
    expect(replaceRoute(promoted, 0, null)).toBe(promoted);
  });

  it('rejects malformed or empty additional track chains', () => {
    expect(isLayout({ ...base, tracks: null })).toBe(false);
    expect(isLayout({ ...base, tracks: [{ start, segments: [] }] })).toBe(false);
    expect(
      isLayout({
        ...base,
        tracks: [{ ...straightRoute(400), start: { ...start, heading: Infinity } }],
      }),
    ).toBe(false);
  });
});

describe.each(DECK_KINDS)('%s crossing', (kind) => {
  const center = { x: 70, z: 0 };
  it('snaps over a lower line, builds both ramps, and samples each level independently', () => {
    const routes = routesOf(base);
    const placement = freePlacement(routes, kind, center, 0);
    expect(placement).toMatchObject({ valid: true });
    const deck = placeTrack(base, routes, kind, placement);
    expect(deck.tracks?.[0].segments).toEqual([{ kind, variant: 'classic' }]);
    const kit = addBridgeRamps(deck, 1);
    expect(kit.tracks![0].segments.map((s) => s.kind)).toEqual(['ramp-up', kind, 'ramp-down']);
    expect(isLayout(JSON.parse(JSON.stringify(kit)))).toBe(true);
    const [ground, top] = routesOf(kit);
    expect(poseOnRoute(ground, 70).elevation).toBe(0);
    for (const [d, h] of [
      [0, 0],
      [100, 34],
      [200, 68],
      [270, 68],
      [340, 68],
      [440, 34],
      [540, 0],
    ]) {
      expect(poseOnRoute(top, d).elevation).toBeCloseTo(h);
    }
    expect(poseOnRoute(top, 270)).toMatchObject({
      x: expect.closeTo(70),
      z: expect.closeTo(0),
      elevation: DECK_HEIGHT,
    });
    const blocked = { ...deck, scenery: [{ kind: 'tree' as const, x: 70, z: 175 }] };
    expect(addBridgeRamps(blocked, 1)).toBe(blocked);
  });
  it('accepts a straight laid under an existing deck and rejects obstructed crossings', () => {
    const elevated: Layout = { ...base, segments: [{ kind, variant: 'classic' }] };
    const routes = routesOf(elevated);
    expect(freePlacement(routes, 'straight', center, 0).valid).toBe(true);
    expect(capPlacement(routes, 'straight', { route: 0, end: 'exit' }).valid).toBe(false);
    expect(capPlacement(routes, 'ramp-down', { route: 0, end: 'exit' }).valid).toBe(true);
    expect(freePlacement(routes, 'left', center, 0).valid).toBe(false);
    expect(
      placeTrack(elevated, routes, 'straight', {
        start: { x: 42, z: -70, heading: Math.PI / 2 },
        valid: true,
      }),
    ).toBe(elevated);
    const decorated: Layout = { ...base, segments: [{ ...classic, feature: 'tunnel' }] };
    expect(freePlacement(routesOf(decorated), kind, center, Math.PI / 2).valid).toBe(false);
    expect(isLayout({ ...elevated, segments: [classic, ...elevated.segments] })).toBe(false);
  });
});
