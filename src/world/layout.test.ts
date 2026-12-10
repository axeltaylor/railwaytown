import { describe, expect, it } from 'vitest';
import { advance } from '../track';
import {
  isLayout,
  measureRoute,
  poseOnRoute,
  routesOf,
  sceneryPose,
  starterLayout,
} from './layout';
import { canExtend, canPlaceScenery, placementStart } from './placement';
import { openPlayroom } from './history';

describe('the playroom route', () => {
  it('starts on an open oval with three legal choices', () => {
    const route = measureRoute(starterLayout().segments);
    expect(route.closed).toBe(false);
    expect(canExtend(route, 'left', 'exit')).toBe(true);
    expect(canExtend(route, 'straight', 'exit')).toBe(true);
    expect(canExtend(route, 'right', 'exit')).toBe(true);
    expect(poseOnRoute(route, route.length + 10)).toEqual({
      ...advance(route.spans.at(-1)!.start, 'straight'),
      elevation: 0,
    });
  });

  it.each(['left', 'right', 'straight'] as const)(
    'joins a %s piece to the start without moving the original track',
    (kind) => {
      const layout = starterLayout();
      const before = measureRoute(layout.segments);
      expect(canExtend(before, kind, 'start')).toBe(true);
      const start = placementStart(before, kind, 'start');
      const after = measureRoute([{ kind, variant: 'classic' }, ...layout.segments], start);
      after.spans.slice(1).forEach((span, i) => {
        expect(span.start.x).toBeCloseTo(before.spans[i].start.x);
        expect(span.start.z).toBeCloseTo(before.spans[i].start.z);
        expect(span.start.heading).toBeCloseTo(before.spans[i].start.heading);
      });
      expect(after.closed).toBe(kind === 'left');
      if (after.closed) expect(canExtend(after, kind, 'start')).toBe(false);
    },
  );

  it('wraps travel across the seam for both the locomotive and trailing coach', () => {
    const segments = starterLayout().segments;
    const loop = measureRoute([...segments, { kind: 'left', variant: 'winter' }]);
    expect(loop.closed).toBe(true);
    expect(canExtend(loop, 'straight', 'exit')).toBe(false);
    expect(poseOnRoute(loop, -15)).toEqual(poseOnRoute(loop, loop.length - 15));
    expect(poseOnRoute(loop, loop.length + 25)).toEqual(poseOnRoute(loop, 25));
  });

  it('rejects a piece that would retrace existing track', () => {
    const route = measureRoute(
      ['straight', 'left', 'left', 'left'].map((kind) => ({
        kind: kind as 'straight' | 'left',
        variant: 'classic',
      })),
    );
    expect(canExtend(route, 'left', 'exit')).toBe(false);
  });
});

describe('saved playrooms', () => {
  it('chooses Christmas only for new towns and keeps the saved theme through edits and copies', () => {
    const records = new Map<string, string>();
    const storage = {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
    };
    const classic = openPlayroom(storage, 'new', 1, false);
    expect(classic.save()).toBe(true);
    expect(openPlayroom(storage, 'saved', 1, true).layout).toEqual(starterLayout());
    const festive = openPlayroom(storage, 'new', 2, true);
    const original = festive.layout;
    expect(original.theme).toBe('christmas');
    expect(original.engine).toBe('santa-sleigh');
    expect(isLayout(original)).toBe(true);
    expect(original.segments.every((piece) => piece.variant === 'christmas')).toBe(true);
    expect(routesOf(original)[0].closed).toBe(false);
    for (const [index, prop] of original.scenery.entries()) {
      expect(
        canPlaceScenery(
          routesOf(original),
          original.scenery.filter((_, i) => i !== index),
          prop,
        ),
      ).toBe(true);
    }
    expect(festive.save()).toBe(true);
    expect(festive.edit({ ...original, scenery: [] })).toBe(true);
    const reopened = openPlayroom(storage, 'saved', 2, false);
    expect(reopened.layout.theme).toBe('christmas');
    expect(reopened.undo()).toBe(true);
    expect(reopened.layout).toEqual(original);
    expect(reopened.saveAs(3, null)).toBe(true);
    expect(openPlayroom(storage, 'saved', 3, false).layout).toEqual(original);
    expect(isLayout({ ...original, theme: 'unknown' })).toBe(false);
  });

  it('round-trips an edit and its undo history across reloads', () => {
    const records = new Map<string, string>();
    const storage = {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => records.set(key, value),
    };
    const game = openPlayroom(storage);
    const before = game.layout;
    game.edit({ ...before, scenery: [] });
    const reopened = openPlayroom(storage);
    expect(reopened.layout.scenery).toEqual([]);
    expect(reopened.undo()).toBe(true);
    expect(openPlayroom(storage).layout).toEqual(before);
  });

  it('preserves both slots when a copy fails and detects stale autosaves', () => {
    const records = new Map<string, string>();
    const storage = {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (key.endsWith('.slot3')) throw Error('quota');
        records.set(key, value);
      },
    };
    const game = openPlayroom(storage);
    expect(game.save()).toBe(true);
    const otherTab = openPlayroom(storage);
    const changed = { ...game.layout, scenery: [] };
    expect(game.edit(changed)).toBe(true);
    expect(otherTab.save()).toBe(false);
    expect(game.saveAs(3, null)).toBe(false);
    expect(game.slot).toBe(1);
    expect(game.saveAs(2, null)).toBe(true);
    expect(game.undo()).toBe(true);
    expect(openPlayroom(storage).layout).toEqual(changed);
    expect(openPlayroom(storage, 'saved', 2).layout).toEqual(starterLayout());
  });

  it('keeps older layouts and round-trips new scenery, straight attachments and cargo', () => {
    const original = starterLayout();
    const next = {
      ...original,
      segments: original.segments.map((segment) =>
        segment.kind === 'straight'
          ? { ...segment, variant: 'christmas' as const, feature: 'tunnel' as const }
          : segment,
      ),
      scenery: [
        ...original.scenery,
        { kind: 'pasture' as const, x: -90, z: 10, heading: Math.PI / 4 },
        { kind: 'cottage' as const, x: -155, z: 100, heading: Math.PI / 2 },
        { kind: 'christmas-tree' as const, x: 20, z: 30, heading: -Math.PI / 4 },
        { kind: 'christmas-presents' as const, x: 120, z: -50 },
        { kind: 'snowman' as const, x: 10, z: 105 },
        { kind: 'gingerbread-cottage' as const, x: -85, z: 40 },
        { kind: 'christmas-station' as const, x: 90, z: -170 },
      ],
      freight: { car: 'wagon', milk: 'wagon' } as const,
      engine: 'santa-sleigh' as const,
    };
    let data = JSON.stringify({ current: original, past: [] });
    const storage = {
      getItem: () => data,
      setItem: (_key: string, value: string) => {
        data = value;
      },
    };
    const game = openPlayroom(storage);
    expect(game.layout).toEqual(original);
    expect(sceneryPose(game.layout.scenery[0]).heading).toBe(0);
    expect(game.edit(next)).toBe(true);
    const reopened = openPlayroom(storage);
    expect(reopened.layout).toEqual(next);
    expect(reopened.undo()).toBe(true);
    expect(reopened.layout).toEqual(original);
    expect(
      isLayout({ ...next, segments: [{ kind: 'left', variant: 'classic', feature: 'crossing' }] }),
    ).toBe(false);
    expect(isLayout({ ...next, scenery: [{ ...original.scenery[0], heading: Infinity }] })).toBe(
      false,
    );
  });

  it('recovers unreadable data and keeps edits usable when storage is full', () => {
    const game = openPlayroom({
      getItem: () => '{',
      setItem: () => {
        throw Error('quota');
      },
    });
    expect(game.layout).toEqual(starterLayout());
    expect(game.edit({ ...game.layout, scenery: [] })).toBe(false);
    expect(game.canUndo).toBe(true);
    expect(game.layout.scenery).toHaveLength(0);
  });

  it('rejects unsupported save versions, empty routes and malformed coordinates', () => {
    const layout = starterLayout();
    expect(isLayout({ ...layout, version: 2 })).toBe(false);
    expect(isLayout({ ...layout, segments: [] })).toBe(false);
    expect(isLayout({ ...layout, scenery: [{ kind: 'tree', x: NaN, z: 0 }] })).toBe(false);
  });
});
