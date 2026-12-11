import type { Layout, Route, SceneryKind } from './layout';

export const WAGON_KINDS = [
  'coach',
  'wagon',
  'timber-wagon',
  'gift-wagon',
  'animal-wagon',
  'mail-wagon',
] as const;
export type WagonKind = (typeof WAGON_KINDS)[number];
export const WAGON_COLORS = ['natural', 'red', 'blue', 'green', 'gold'] as const;
export type WagonColor = (typeof WAGON_COLORS)[number];
export const MAX_WAGONS = 10;
export const TRAIN_SPEEDS = [20, 36, 60] as const;
export type TrainSpeed = 0 | 1 | 2;

export type Wagon = { id: string; kind: WagonKind; color?: WagonColor; loaded?: boolean };
export type MilkLocation =
  { location: 'farm' | 'station' | 'waiting' } | { location: 'wagon'; id: string };
export type Train = { wagons: Wagon[]; milk: MilkLocation };
export type TrainFootprint = { front: number; rear: number };

// Same wheelbases and coupling datums as the existing wooden models, in mm.
export const ENGINE_HALF_WHEELBASE = 16.75;
export const WAGON_HALF_WHEELBASE = 13.7;
// Leave a little extra swing room for the inside corners of the cars on 110 mm bends.
const FIRST_OFFSET = 62;
const NEXT_OFFSET = 58;
const END_MARGIN = 1;
const LOOP_GAP = 8;
export const wagonOffset = (index: number) => FIRST_OFFSET + index * NEXT_OFFSET;
export function trainFootprint(count: number): TrainFootprint {
  return { front: 30, rear: count ? wagonOffset(count - 1) + 30 : 34 };
}

export function trainOf(layout: Layout): Train {
  if (layout.train) return layout.train;
  const legacy = layout.freight;
  const kind = legacy?.car ?? 'coach';
  return {
    wagons: [{ id: 'car-1', kind }],
    milk:
      legacy?.milk === 'wagon' && kind === 'wagon'
        ? { location: 'wagon', id: 'car-1' }
        : {
            location:
              legacy?.milk === 'wagon'
                ? 'waiting'
                : legacy?.milk === 'station'
                  ? 'station'
                  : 'farm',
          },
  };
}

export function withTrain(layout: Layout, train: Train): Layout {
  const next = { ...layout, train };
  delete next.freight;
  return next;
}

export function isTrain(value: unknown): value is Train {
  if (!value || typeof value !== 'object') return false;
  const train = value as Partial<Train>;
  if (!Array.isArray(train.wagons) || train.wagons.length > MAX_WAGONS) return false;
  const ids = new Set<string>();
  for (const car of train.wagons) {
    if (
      !car ||
      typeof car.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,48}$/.test(car.id) ||
      ids.has(car.id) ||
      !WAGON_KINDS.includes(car.kind) ||
      (car.color !== undefined && !WAGON_COLORS.includes(car.color)) ||
      (car.loaded !== undefined && (typeof car.loaded !== 'boolean' || car.kind === 'wagon'))
    )
      return false;
    ids.add(car.id);
  }
  const milk = train.milk;
  return (
    !!milk &&
    (milk.location === 'farm' ||
      milk.location === 'station' ||
      milk.location === 'waiting' ||
      (milk.location === 'wagon' &&
        train.wagons.some((car) => car.id === milk.id && car.kind === 'wagon')))
  );
}

export function newWagon(train: Train, kind: WagonKind): Wagon {
  let number = 1;
  while (train.wagons.some((car) => car.id === 'car-' + number)) number++;
  return {
    id: 'car-' + number,
    kind,
    ...(kind !== 'coach' && kind !== 'wagon' ? { loaded: true } : {}),
  };
}

export function fitsTrain(route: Route, count: number) {
  const { front, rear } = trainFootprint(count);
  return front + rear + (route.closed ? LOOP_GAP : END_MARGIN * 2) <= route.length;
}

export function activeWagons(layout: Layout, route: Route): Wagon[] {
  if (layout.engine === 'santa-sleigh') return [];
  const cars = trainOf(layout).wagons;
  let count = cars.length;
  while (count > 0 && !fitsTrain(route, count)) count--;
  return cars.slice(0, count);
}

export function travelBounds(route: Route, count: number) {
  const { front, rear } = trainFootprint(count);
  return {
    min: rear + END_MARGIN,
    max: Math.max(rear + END_MARGIN, route.length - front - END_MARGIN),
  };
}

export function constrainTravel(route: Route, travel: number, count: number) {
  if (route.closed) return ((travel % route.length) + route.length) % route.length;
  const { min, max } = travelBounds(route, count);
  return Math.max(min, Math.min(max, travel));
}

export function wagonLoaded(train: Train, car: Wagon) {
  return car.kind === 'wagon'
    ? train.milk.location === 'wagon' && train.milk.id === car.id
    : !!car.loaded;
}

export function removeWagon(train: Train, id: string): Train {
  return {
    wagons: train.wagons.filter((car) => car.id !== id),
    milk:
      train.milk.location === 'wagon' && train.milk.id === id ? { location: 'farm' } : train.milk,
  };
}

export const cargoStops: Record<Exclude<WagonKind, 'wagon'>, readonly SceneryKind[]> = {
  coach: ['station', 'christmas-station'],
  'timber-wagon': ['tree'],
  'gift-wagon': ['christmas-presents', 'gingerbread-cottage', 'christmas-tree'],
  'animal-wagon': ['pasture'],
  'mail-wagon': ['cottage', 'gingerbread-cottage'],
};
export const deliveryStops: readonly SceneryKind[] = ['station', 'christmas-station'];

export function nextVelocity(velocity: number, target: number, dt: number) {
  const step = (target === 0 || Math.sign(target) !== Math.sign(velocity) ? 110 : 45) * dt;
  return velocity + Math.sign(target - velocity) * Math.min(Math.abs(target - velocity), step);
}
