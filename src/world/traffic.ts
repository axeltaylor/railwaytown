import { CROSSING_BUS_STOP, CROSSING_HALF_WIDTH } from '../track/dimensions';
import type { Route } from './layout';

export const TRAIN_SPEED = 36;
export const TRAILING_CAR_OFFSET = 56;
const FRONT_CLEARANCE = 30 + CROSSING_HALF_WIDTH;
const REAR_CLEARANCE = TRAILING_CAR_OFFSET + 29 + CROSSING_HALF_WIDTH;
const GATE_TIME = 0.26;
const BUS_TIME = 1.65;
const TRIP_TIME = GATE_TIME * 2 + BUS_TIME;

export type Crossing = { side: 1 | -1; waiting: boolean; elapsed?: number };

export function crossingClear(route: Route, travel: number, middle: number, ahead = 0) {
  const offset = middle - travel;
  const front = FRONT_CLEARANCE + ahead;
  if (!route.closed) return offset > front || offset < -REAR_CLEARANCE;
  // The crossing may be ahead of the engine or under a car behind the lap boundary.
  const forward = ((offset % route.length) + route.length) % route.length;
  return forward > front && forward < route.length - REAR_CLEARANCE;
}

export function canStartBus(route: Route, travel: number, middle: number, playing: boolean) {
  const lookahead = playing ? TRAIN_SPEED * TRIP_TIME : 0;
  const ahead = route.closed
    ? lookahead
    : Math.max(0, Math.min(lookahead, route.length - 22 - travel));
  return crossingClear(route, travel, middle, ahead);
}

export function advanceCrossing(crossing: Crossing, dt: number) {
  if (crossing.elapsed === undefined) return;
  crossing.elapsed += dt;
  if (crossing.elapsed >= TRIP_TIME) {
    crossing.side = crossing.side === 1 ? -1 : 1;
    delete crossing.elapsed;
  }
}

export function crossingMotion({ side, elapsed }: Crossing) {
  const time = elapsed ?? 0;
  const gate = Math.min(1, time / GATE_TIME, (TRIP_TIME - time) / GATE_TIME);
  const passage = Math.max(0, Math.min(1, (time - GATE_TIME) / BUS_TIME));
  const eased = passage * passage * (3 - 2 * passage);
  return { gate, offset: side * CROSSING_BUS_STOP * (1 - 2 * eased), direction: -side };
}
