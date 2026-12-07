import { describe, expect, it } from 'vitest';
import { advance, type TrackKind } from '../track/path';
import { findClosure } from './closure';
import { replaceRoute, routesOf, starterLayout, type Layout } from './layout';
import { capPlacement, clearsScenery, placeTrack } from './placement';

const start = { x: 0, z: 0, heading: 0 };

function layout(...kinds: TrackKind[]): Layout {
  return {
    version: 1,
    start,
    segments: kinds.map((kind) => ({ kind, variant: 'classic' })),
    scenery: [],
  };
}

function verifyClosure(before: Layout, route: number, pieces: TrackKind[]) {
  let after = before;
  for (const kind of pieces) {
    const routes = routesOf(after);
    expect(clearsScenery(routes[route].exit, kind, after.scenery)).toBe(true);
    const placement = capPlacement(routes, kind, { route, end: 'exit' });
    expect(placement.valid).toBe(true);
    const next = placeTrack(after, routes, kind, placement);
    expect(next).not.toBe(after);
    expect(routesOf(next)).toHaveLength(routes.length);
    after = next;
  }
  expect(routesOf(after)[route].closed).toBe(true);
}

describe('planning a legal loop', () => {
  it('finds the one missing starter piece and leaves the layout unchanged', () => {
    const before = starterLayout();
    const copy = structuredClone(before);
    const pieces = findClosure(before, 0);
    expect(pieces).toEqual(['left']);
    verifyClosure(before, 0, pieces!);
    expect(before).toEqual(copy);
  });

  it('closes a long straight even when the route has an arbitrary rotation and position', () => {
    const before = {
      ...layout(...Array.from({ length: 24 }, () => 'straight' as const)),
      start: { x: 15.4, z: -64.1, heading: 0.51 },
    };
    const pieces = findClosure(before, 0);
    expect(pieces).toHaveLength(22);
    expect(pieces).toContain('ramp-up');
    expect(pieces).toContain('ramp-down');
    verifyClosure(before, 0, pieces!);
  });

  it.each([
    ['left-up', ['left-raised', 'left-down', 'left']],
    ['left-down', ['left-up', 'left-raised', 'left-raised']],
    ['left-raised', ['left-raised', 'left-raised', 'left-raised']],
    [
      'hill-up-low',
      ['hill-up-high', 'left-raised', 'left-raised', 'straight-down', 'straight', 'left', 'left'],
    ],
    [
      'hill-up-high',
      ['left-raised', 'left-raised', 'straight-down', 'straight', 'left', 'left', 'hill-up-low'],
    ],
  ] satisfies [TrackKind, TrackKind[]][])('closes the seam with %s', (last, existing) => {
    const before = layout(...existing);
    expect(findClosure(before, 0)).toEqual([last]);
    verifyClosure(before, 0, [last]);
  });

  it('only connects a planar match when the open connectors have the same height', () => {
    const before = layout('left', 'left', 'left', 'left-up');
    expect(routesOf(before)[0].closed).toBe(false);
    expect(findClosure(before, 0)).toBeNull();
  });

  it('uses the mirrored shortest loop when a foreign railway blocks one side', () => {
    const before = replaceRoute(layout('straight'), 1, {
      start: { x: 130, z: -220, heading: 0 },
      segments: [{ kind: 'straight', variant: 'classic' }],
    });
    const pieces = findClosure(before, 0);
    expect(pieces?.[0]).toBe('right');
    expect(pieces).toHaveLength(5);
    verifyClosure(before, 0, pieces!);
  });

  it('finds a shortest detour when both five-piece loops are blocked', () => {
    const before = {
      ...layout('straight'),
      tracks: [-220, 220].map((z) => ({
        start: { ...start, z },
        segments: layout('straight').segments,
      })),
    };
    const pieces = findClosure(before, 0);
    expect(pieces).toHaveLength(7);
    verifyClosure(before, 0, pieces!);
  });

  it('climbs and descends mid-completion to bridge another railway', () => {
    const before = {
      ...layout('straight'),
      tracks: [-290, 150].map((z) => ({
        start: { x: 70, z, heading: Math.PI / 2 },
        segments: layout('straight').segments,
      })),
    };
    const pieces = findClosure(before, 0);
    expect(pieces).toHaveLength(5);
    const turn = pieces![0].startsWith('left') ? 'left' : 'right';
    expect(pieces!.slice(0, 2)).toContain(`${turn}-up`);
    expect(pieces![2]).toBe('viaduct');
    expect(pieces!.slice(3)).toContain(`${turn}-down`);
    verifyClosure(before, 0, pieces!);
  });

  it('routes around scenery and can close a selected additional chain', () => {
    const before = replaceRoute(
      { ...layout('straight'), scenery: [{ kind: 'tree', x: 718, z: 468 }] },
      1,
      {
        start: { x: 500, z: 500, heading: 0 },
        segments: [{ kind: 'straight', variant: 'classic' }],
      },
    );
    const pieces = findClosure(before, 1);
    expect(pieces).toHaveLength(5);
    expect(pieces).not.toContain('left');
    verifyClosure(before, 1, pieces!);
  });

  it('avoids a tempting bridge to a foreign connector', () => {
    const before = replaceRoute(layout('straight'), 1, {
      start: advance(advance(start, 'straight'), 'left'),
      segments: [{ kind: 'straight', variant: 'classic' }],
    });
    const pieces = findClosure(before, 0);
    expect(pieces).toHaveLength(5);
    expect(pieces).not.toContain('left');
    verifyClosure(before, 0, pieces!);
  });

  it('does not retrace the same chain while trying to close it', () => {
    const before = layout('straight', 'left', 'left', 'left');
    const routes = routesOf(before);
    expect(capPlacement(routes, 'left', { route: 0, end: 'exit' }).valid).toBe(false);
    expect(findClosure(before, 0)).toBeNull();
  });

  it('returns null for an unavailable route, a completed loop, or a blocked exit', () => {
    expect(findClosure(layout('left', 'left', 'left', 'left'), 0)).toBeNull();
    expect(findClosure(layout('left'), 2)).toBeNull();
    const blocked = replaceRoute(layout('straight'), 1, {
      start: { x: 174, z: -70, heading: Math.PI / 2 },
      segments: [{ kind: 'straight', variant: 'classic' }],
    });
    expect(findClosure(blocked, 0)).toBeNull();
  });
});
