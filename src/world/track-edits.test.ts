import { expect, it } from 'vitest';
import { HILL_APPROACHES, TRACK_VARIANTS, type TrackKind } from '../track/path';
import { isLayout, poseOnRoute, routesOf, starterLayout, type Layout } from './layout';
import {
  applyTrackEdit,
  hillEdit,
  removeTrack,
  swapChoices,
  swapTrack,
  trackRemovalBlock,
} from './track-edits';

function town(kinds: TrackKind[]): Layout {
  return {
    version: 1,
    start: { x: 0, z: 0, heading: 0 },
    scenery: [],
    segments: kinds.map((kind, i) => ({
      kind,
      variant: TRACK_VARIANTS[i % TRACK_VARIANTS.length],
    })),
  };
}
const straightaway = (): TrackKind[] => Array(5).fill('straight');

it.each([0, 1])('opens route %i at any loop piece without disturbing the town', (line) => {
  const loop = town(['left-up', 'viaduct', 'left-down', 'left', 'straight', 'left']);
  loop.segments[4].feature = 'crossing';
  const separate = town(['straight', 'right', 'straight']);
  const other = { start: { x: 800, z: 400, heading: 0 }, segments: separate.segments };
  const layout: Layout =
    line === 0
      ? { ...loop, tracks: [other] }
      : { ...separate, tracks: [{ start: other.start, segments: loop.segments }] };
  const routes = routesOf(layout);
  const before = routes[line];
  expect(before.closed).toBe(true);
  for (const index of before.spans.keys()) {
    expect(trackRemovalBlock(routes, line, index)).toBeUndefined();
    const opened = removeTrack(layout, routes, line, index);
    const after = routesOf(opened);
    const expected = [...before.spans.slice(index + 1), ...before.spans.slice(0, index)];
    expect(after[line].closed).toBe(false);
    expect(after[line].spans).toHaveLength(expected.length);
    expect(isLayout(JSON.parse(JSON.stringify(opened)))).toBe(true);
    expect(after[1 - line]).toEqual(routes[1 - line]);
    for (const [i, span] of after[line].spans.entries()) {
      const original = expected[i];
      expect(span.kind).toBe(original.kind);
      expect(span.variant).toBe(original.variant);
      expect(span.feature).toBe(original.feature);
      expect(span.start.x).toBeCloseTo(original.start.x, 6);
      expect(span.start.z).toBeCloseTo(original.start.z, 6);
      expect(Math.cos(span.start.heading - original.start.heading)).toBeCloseTo(1, 6);
    }
  }
});

it('keeps open-line middle pieces and the last main track protected', () => {
  const layout = town(['straight', 'left', 'straight']);
  const routes = routesOf(layout);
  expect(trackRemovalBlock(routes, 0, 1)).toBe('removeEndOnly');
  expect(removeTrack(layout, routes, 0, 1)).toBe(layout);
  expect(removeTrack(layout, routes, 0, 0).segments).toEqual(layout.segments.slice(1));
  expect(removeTrack(layout, routes, 0, 2).segments).toEqual(layout.segments.slice(0, -1));
  const single = town(['straight']);
  single.tracks = [{ start: { x: 0, z: 500, heading: 0 }, segments: single.segments }];
  expect(trackRemovalBlock(routesOf(single), 0, 0)).toBe('keepTrack');
  expect(removeTrack(single, routesOf(single), 0, 0)).toBe(single);
  expect(removeTrack(single, routesOf(single), 1, 0).tracks).toBeUndefined();
});

it('raises a closed loop across its storage seam and restores every original style', () => {
  const layout = town([
    'straight',
    'straight',
    'straight',
    'left',
    'left',
    ...straightaway(),
    'left',
    'left',
    'straight',
    'straight',
  ]);
  const before = routesOf(layout);
  expect(before[0].closed).toBe(true);
  const edit = hillEdit(layout, before, 0, 0)!;
  const raised = applyTrackEdit(layout, edit);
  const after = routesOf(raised);
  expect(after[0].closed).toBe(true);
  expect(isLayout(JSON.parse(JSON.stringify(raised)))).toBe(true);
  expect(after[0].spans.map((s) => s.start)).toEqual(before[0].spans.map((s) => s.start));
  expect(raised.segments.map((s) => s.variant)).toEqual(layout.segments.map((s) => s.variant));
  expect(poseOnRoute(after[0], 70).elevation).toBe(68);
  const swapped = swapTrack(raised, after, 0, 0, 'hill-bridge');
  expect(swapped.segments[0].kind).toBe('hill-bridge');
  expect(applyTrackEdit(swapped, hillEdit(swapped, routesOf(swapped), 0, 0)!)).toEqual(layout);
});

it('preserves a line crossing below a swapped deck and blocks flattening onto it', () => {
  const layout = town(straightaway());
  const hill = applyTrackEdit(layout, hillEdit(layout, routesOf(layout), 0, 2)!);
  hill.tracks = [
    {
      start: { x: 350, z: -70, heading: Math.PI / 2 },
      segments: [{ kind: 'straight', variant: 'classic' }],
    },
  ];
  const swapped = swapTrack(hill, routesOf(hill), 0, 2, 'hill-bridge');
  expect(swapped.segments[2].kind).toBe('hill-bridge');
  expect(swapped.tracks).toEqual(hill.tracks);
  expect(hillEdit(swapped, routesOf(swapped), 0, 2)).toBeUndefined();
  expect(swapChoices(swapped, routesOf(swapped), 1, 0)).toEqual([]);
});

it('respects scenery and features when converting local tracks', () => {
  const layout = town(straightaway());
  expect(hillEdit(layout, routesOf(layout), 0, 0)?.changes).toHaveLength(1);
  layout.segments[1].feature = 'tunnel';
  expect(hillEdit(layout, routesOf(layout), 0, 2)).toBeUndefined();
  delete layout.segments[1].feature;
  layout.segments[3].kind = 'right';
  expect(hillEdit(layout, routesOf(layout), 0, 2)?.changes[2].piece.kind).toBe('right-down');
  layout.segments[3].kind = 'straight';
  layout.scenery = [{ kind: 'tree', x: 350, z: 66 }];
  expect(swapChoices(layout, routesOf(layout), 0, 2)).toEqual(['tunnel']);
  layout.scenery = [{ ...layout.scenery[0], z: 0 }];
  expect(hillEdit(layout, routesOf(layout), 0, 2)).toBeUndefined();
});

it('swaps a straight to a valley without moving its neighbours or changing its style', () => {
  const layout = town(straightaway());
  const routes = routesOf(layout);
  const valley = swapTrack(layout, routes, 0, 2, 'valley');
  expect(valley.segments[2]).toEqual({ kind: 'valley', variant: 'alpine' });
  expect(routesOf(valley)[0].spans.map((s) => s.start)).toEqual(
    routes[0].spans.map((s) => s.start),
  );
  expect(hillEdit(valley, routesOf(valley), 0, 2)).toBeUndefined();
  expect(hillEdit(valley, routesOf(valley), 0, 1)).toBeUndefined();
  expect(swapTrack(valley, routesOf(valley), 0, 2, 'straight')).toEqual(layout);
  const occupied: Layout = { ...layout, scenery: [{ kind: 'tree', x: 350, z: 72 }] };
  expect(swapChoices(occupied, routesOf(occupied), 0, 2)).not.toContain('valley');
});

it.each(['left', 'right'] as const)(
  'swaps %s curves to matching valley curves without changing the route',
  (kind) => {
    const layout = town(['straight', kind, 'straight']);
    const routes = routesOf(layout);
    const choice = `${kind}-valley` as const;
    expect(swapChoices(layout, routes, 0, 1)).toEqual([choice]);
    const valley = swapTrack(layout, routes, 0, 1, choice);
    expect(valley.segments[1]).toEqual({ kind: choice, variant: 'meadow' });
    expect(routesOf(valley)[0].spans.map((s) => s.start)).toEqual(
      routes[0].spans.map((s) => s.start),
    );
    expect(hillEdit(valley, routesOf(valley), 0, 1)).toBeUndefined();
    expect(swapTrack(valley, routesOf(valley), 0, 1, kind)).toEqual(layout);
  },
);

it('samples all four half-height ramps and validates their joins in a saved layout', () => {
  const [a, b, c, d] = HILL_APPROACHES;
  const raised = town([a, b, 'viaduct', c, d]);
  expect(isLayout(raised)).toBe(true);
  expect(applyTrackEdit(raised, hillEdit(raised, routesOf(raised), 0, 2)!)).toEqual(
    town(straightaway()),
  );
  const route = routesOf(raised)[0];
  expect(
    [0, 70, 140, 210, 280, 420, 490, 560, 630, 700].map((d) => poseOnRoute(route, d).elevation),
  ).toEqual([0, 17, 34, 51, 68, 68, 51, 34, 17, 0]);
  raised.segments[0].kind = 'ramp-up';
  expect(isLayout(raised)).toBe(false);
});

it.each(['straight', 'left', 'right'] as const)(
  'raises and lowers only the free end of a %s',
  (kind) => {
    for (const [kinds, index, direction] of [
      [[kind], 0, 'up'],
      [['straight', kind], 1, 'up'],
      [[kind, 'straight'], 0, 'down'],
    ] as const) {
      const flat = town([...kinds]);
      const edit = hillEdit(flat, routesOf(flat), 0, index)!;
      expect(edit.changes).toEqual([
        { index, piece: { kind: kind + '-' + direction, variant: flat.segments[index].variant } },
      ]);
      const raised = applyTrackEdit(flat, edit);
      expect(isLayout(raised)).toBe(true);
      expect(routesOf(raised)[0].exit).toEqual(routesOf(flat)[0].exit);
      expect(applyTrackEdit(raised, hillEdit(raised, routesOf(raised), 0, index)!)).toEqual(flat);
    }
  },
);

it('raises a bend and just its adjacent tracks inside a four-curve loop', () => {
  const flat = town(['right', 'right', 'right', 'right']);
  const edit = hillEdit(flat, routesOf(flat), 0, 0)!;
  const raised = applyTrackEdit(flat, edit);
  expect(raised.segments.map((s) => s.kind)).toEqual([
    'right-raised',
    'right-down',
    'right',
    'right-up',
  ]);
  expect(routesOf(raised)[0].closed).toBe(true);
  expect(isLayout(raised)).toBe(true);
  expect(applyTrackEdit(raised, hillEdit(raised, routesOf(raised), 0, 0)!)).toEqual(flat);
});

it.each([0, 1, 2, 3, 4])('raises track %i in the starter town', (index) => {
  const flat = starterLayout();
  expect(hillEdit(flat, routesOf(flat), 0, index)?.changes.length).toBe(
    index === 0 || index === 4 ? 1 : 3,
  );
});

it('lifts either connector of a lone curve and keeps the opposite connector fixed', () => {
  const townWithCurve = town(['right']);
  let layout = townWithCurve;
  for (const [end, kind] of [
    ['start', 'right-down'],
    ['exit', 'right-raised'],
    ['start', 'right-up'],
    ['exit', 'right'],
  ] as const) {
    const edit = hillEdit(layout, routesOf(layout), 0, 0, end)!;
    expect(edit.changes).toHaveLength(1);
    layout = applyTrackEdit(layout, edit);
    expect(layout.segments[0].kind).toBe(kind);
  }
  expect(layout).toEqual(townWithCurve);
});
