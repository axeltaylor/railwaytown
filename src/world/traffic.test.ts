import { describe, expect, it } from 'vitest';
import { measureRoute } from './layout';
import {
  advanceCrossing,
  canStartBus,
  crossingClear,
  crossingMotion,
  type Crossing,
} from './traffic';

describe('road crossing traffic', () => {
  const straight = { kind: 'straight', variant: 'classic' } as const;

  it('waits for the front of the train and its trailing car', () => {
    const route = measureRoute([straight, straight, straight]);
    const middle = 210;
    expect(canStartBus(route, 100, middle, false)).toBe(true);
    expect(canStartBus(route, 100, middle, true)).toBe(false);
    expect(canStartBus(route, 175, middle, false)).toBe(false);
    expect(canStartBus(route, 300, middle, true)).toBe(false);
    expect(canStartBus(route, 325, middle, true)).toBe(true);
  });

  it('accounts for train occupancy across the lap boundary', () => {
    const route = measureRoute(
      Array.from({ length: 4 }, () => ({ kind: 'left', variant: 'classic' })),
    );
    expect(route.closed).toBe(true);
    expect(crossingClear(route, route.length - 20, 15)).toBe(false);
    expect(crossingClear(route, 30, route.length - 60)).toBe(false);
    expect(crossingClear(route, 100, route.length - 60)).toBe(true);
  });

  it('opens the gate before moving the bus and closes it once the bus reaches the other side', () => {
    const traffic: Crossing = { side: 1, waiting: false, elapsed: 0 };
    const start = crossingMotion(traffic);
    advanceCrossing(traffic, 0.26);
    expect(crossingMotion(traffic)).toMatchObject({ gate: 1, offset: start.offset });
    advanceCrossing(traffic, 0.825);
    expect(crossingMotion(traffic)).toMatchObject({ gate: 1, offset: 0 });
    advanceCrossing(traffic, 1.2);
    expect(crossingMotion(traffic)).toMatchObject({ gate: 0, offset: -start.offset });
    expect(traffic.elapsed).toBeUndefined();
  });
});
