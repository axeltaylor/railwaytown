import { describe, expect, it } from 'vitest';
import { isLayout, measureRoute, starterLayout } from './layout';
import {
  activeWagons,
  constrainTravel,
  fitsTrain,
  newWagon,
  nextVelocity,
  removeWagon,
  trainFootprint,
  trainOf,
  travelBounds,
  wagonLoaded,
  withTrain,
  type Train,
} from './train';
import { crossingClear, canStartBus } from './traffic';
import { carPoseOnRoute } from './train-motion';
import { ENGINE_HALF_WHEELBASE, WAGON_HALF_WHEELBASE, wagonOffset } from './train';
import { openPlayroom } from './history';

describe('modular train', () => {
  const straight = { kind: 'straight', variant: 'classic' } as const;
  it('migrates existing coach, loaded freight and hidden milk without changing old snapshots', () => {
    const legacy = { ...starterLayout(), freight: { car: 'wagon', milk: 'wagon' } as const };
    const train = trainOf(legacy);
    expect(train.wagons).toEqual([{ id: 'car-1', kind: 'wagon' }]);
    expect(wagonLoaded(train, train.wagons[0])).toBe(true);
    const waiting = trainOf({ ...legacy, freight: { car: 'coach', milk: 'wagon' } });
    expect(waiting.milk).toEqual({ location: 'waiting' });
    expect(withTrain(legacy, train).freight).toBeUndefined();
    expect(isLayout(withTrain(legacy, train))).toBe(true);
    expect(legacy.freight.milk).toBe('wagon');
  });
  it('parks the tail on short tracks and retains the whole ordered train', () => {
    const train = trainOf(starterLayout());
    train.wagons.push(newWagon(train, 'timber-wagon'), { id: 'car-3', kind: 'coach' });
    const layout = withTrain(starterLayout(), train);
    const short = measureRoute([straight]);
    expect(activeWagons(layout, short).map((car) => car.id)).toEqual(['car-1']);
    expect(train.wagons).toHaveLength(3);
    const long = measureRoute([straight, straight, straight]);
    expect(activeWagons(layout, long)).toEqual(train.wagons);
    expect(activeWagons({ ...layout, engine: 'santa-sleigh' }, long)).toEqual([]);
    expect(fitsTrain(short, 2)).toBe(false);
    const { min, max } = travelBounds(long, 3);
    expect(constrainTravel(long, -50, 3)).toBe(min);
    expect(constrainTravel(long, 500, 3)).toBe(max);
    expect(min - trainFootprint(3).rear).toBeGreaterThan(0);
    expect(max + trainFootprint(3).front).toBeLessThan(long.length);
  });
  it('uses the last wagon for crossing clearance in both directions and across the loop seam', () => {
    const route = measureRoute([straight, straight, straight, straight]);
    const three = trainFootprint(3);
    expect(crossingClear(route, 300, 150, 0, three)).toBe(false);
    expect(crossingClear(route, 300, 150)).toBe(true);
    expect(canStartBus(route, 340, 110, true, three, -60, -60)).toBe(false);
    const loop = measureRoute(
      Array.from({ length: 4 }, () => ({ kind: 'left', variant: 'classic' })),
    );
    expect(crossingClear(loop, 20, loop.length - 150, 0, three)).toBe(false);
    expect(crossingClear(loop, 20, loop.length - 150)).toBe(true);
  });
  it('validates IDs, payload and colors and returns milk when its wagon is removed', () => {
    const train: Train = {
      wagons: [
        { id: 'one', kind: 'wagon' },
        { id: 'two', kind: 'coach', color: 'red', loaded: true },
      ],
      milk: { location: 'wagon', id: 'one' },
    };
    const layout = withTrain(starterLayout(), train);
    expect(isLayout(layout)).toBe(true);
    expect(
      isLayout(withTrain(layout, { ...train, wagons: [...train.wagons, train.wagons[0]] })),
    ).toBe(false);
    expect(isLayout(withTrain(layout, { ...train, milk: { location: 'wagon', id: 'two' } }))).toBe(
      false,
    );
    expect(removeWagon(train, 'one').milk).toEqual({ location: 'farm' });
    expect(removeWagon(train, 'two').milk).toEqual(train.milk);
  });
  it('persists edits, cargo and wagon order across reload and undo', () => {
    const records = new Map<string, string>();
    const storage = {
      getItem: (key: string) => records.get(key) ?? null,
      setItem: (key: string, value: string) => {
        records.set(key, value);
      },
    };
    const game = openPlayroom(storage);
    const before = game.layout;
    const train = trainOf(before);
    const next = withTrain(before, {
      ...train,
      wagons: [{ id: 'gift', kind: 'gift-wagon', loaded: true, color: 'green' }, ...train.wagons],
    });
    game.edit(next);
    const reopened = openPlayroom(storage);
    expect(reopened.layout).toEqual(next);
    expect(reopened.undo()).toBe(true);
    expect(reopened.layout).toEqual(before);
  });
  it('keeps rigid car bodies apart around both directions of the tightest bend', () => {
    for (const kind of ['left', 'right'] as const) {
      const route = measureRoute(Array.from({ length: 4 }, () => ({ kind, variant: 'classic' })));
      for (let travel = 0; travel < route.length; travel += 2) {
        const poses = [
          carPoseOnRoute(route, travel, ENGINE_HALF_WHEELBASE),
          ...Array.from({ length: 4 }, (_, i) =>
            carPoseOnRoute(route, travel - wagonOffset(i), WAGON_HALF_WHEELBASE),
          ),
        ];
        for (let i = 1; i < poses.length; i++) {
          const a = poses[i - 1],
            b = poses[i];
          const axisA = [Math.cos(a.heading), Math.sin(a.heading)];
          const axisB = [Math.cos(b.heading), Math.sin(b.heading)];
          const axes = [axisA, [-axisA[1], axisA[0]], axisB, [-axisB[1], axisB[0]]];
          const dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1];
          expect(
            axes.some((axis) => {
              const delta = Math.abs(dot([a.x - b.x, a.z - b.z], axis));
              const reachA =
                (i === 1 ? 28.7 : 25) * Math.abs(dot(axisA, axis)) +
                14.3 * Math.abs(dot([-axisA[1], axisA[0]], axis));
              const reachB =
                25 * Math.abs(dot(axisB, axis)) + 14.3 * Math.abs(dot([-axisB[1], axisB[0]], axis));
              return delta > reachA + reachB;
            }),
          ).toBe(true);
        }
      }
    }
  });
  it('pitches its wheelbase on a ramp and keeps the same pose across a loop seam', () => {
    const ramp = measureRoute([{ kind: 'ramp-up', variant: 'classic' }]);
    const pose = carPoseOnRoute(ramp, ramp.length / 2, WAGON_HALF_WHEELBASE);
    expect(pose.elevation).toBeGreaterThan(0);
    expect(pose.pitch).toBeGreaterThan(0);
    const loop = measureRoute(
      Array.from({ length: 4 }, () => ({ kind: 'left', variant: 'classic' })),
    );
    const a = carPoseOnRoute(loop, -30, WAGON_HALF_WHEELBASE);
    const b = carPoseOnRoute(loop, loop.length - 30, WAGON_HALF_WHEELBASE);
    expect(a.x).toBeCloseTo(b.x);
    expect(a.z).toBeCloseTo(b.z);
    expect(a.heading).toBeCloseTo(b.heading);
  });
  it('accelerates, brakes and reverses without jumping', () => {
    expect(nextVelocity(0, 36, 0.1)).toBeGreaterThan(0);
    expect(nextVelocity(10, 36, 0.1)).toBeCloseTo(14.5);
    expect(nextVelocity(36, 0, 0.1)).toBeCloseTo(25);
    expect(nextVelocity(5, -36, 0.1)).toBeCloseTo(-6);
  });
});
