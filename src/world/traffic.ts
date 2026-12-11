import { CROSSING_BUS_STOP, CROSSING_HALF_WIDTH } from '../track/dimensions';
import type { Route } from './layout';
import { trainFootprint, type TrainFootprint } from './train';

export const TRAIN_SPEED = 36;

const GATE_TIME = 0.26;
const BUS_TIME = 1.65;
const TRIP_TIME = GATE_TIME * 2 + BUS_TIME;

export type Crossing = { side: 1 | -1; waiting: boolean; elapsed?: number };

export function crossingClear(
  route: Route,
  travel: number,
  middle: number,
  ahead = 0,
  footprint: TrainFootprint = trainFootprint(1),
  behind = 0,
) {
  const offset = middle - travel;
  const front = footprint.front + CROSSING_HALF_WIDTH + ahead;
  const rear = footprint.rear + CROSSING_HALF_WIDTH + behind;
  if (!route.closed) return offset > front || offset < -rear;
  if (front + rear >= route.length) return false;
  const forward = ((offset % route.length) + route.length) % route.length;
  return forward > front && forward < route.length - rear;
}

export function canStartBus(
  route: Route,
  travel: number,
  middle: number,
  playing: boolean,
  footprint: TrainFootprint = trainFootprint(1),
  velocity = playing ? TRAIN_SPEED : 0,
  target = playing ? velocity : 0,
) {
  const forward = Math.max(0, velocity, target) * TRIP_TIME;
  const backward = Math.max(0, -velocity, -target) * TRIP_TIME;
  const ahead = route.closed
    ? forward
    : Math.max(0, Math.min(forward, route.length - footprint.front - travel));
  const behind = route.closed ? backward : Math.max(0, Math.min(backward, travel - footprint.rear));
  return crossingClear(route, travel, middle, ahead, footprint, behind);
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
