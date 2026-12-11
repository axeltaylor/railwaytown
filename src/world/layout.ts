import { isTrain, type Train } from './train';
import {
  advance,
  endElevation,
  trackElevation,
  sampleTrack,
  trackLength,
  transformPose,
  TRACK_FEATURES,
  TRACK_KINDS,
  TRACK_VARIANTS,
} from '../track/path';
import type { Pose, Segment } from '../track/path';

export const SCENERY_KINDS = [
  'tree',
  'station',
  'pond',
  'pasture',
  'water-tower',
  'cottage',
  'christmas-tree',
  'christmas-presents',
  'snowman',
  'gingerbread-cottage',
  'christmas-station',
] as const;
export type SceneryKind = (typeof SCENERY_KINDS)[number];
export type EngineKind = 'engine' | 'santa-sleigh';
export type Milk = 'farm' | 'wagon' | 'station';
export type Freight = { car: 'coach' | 'wagon'; milk: Milk };
export interface Prop {
  kind: SceneryKind;
  x: number;
  z: number;
  heading?: number;
}

export function sceneryPose({ x, z, heading = 0 }: Prop): Pose {
  return { x, z, heading };
}

export function canRotateScenery(kind: SceneryKind): boolean {
  return kind !== 'tree';
}

export interface TrackChain {
  start: Pose;
  segments: Segment[];
}
export interface Layout {
  version: 1;
  start?: Pose;
  segments: Segment[];
  scenery: Prop[];
  tracks?: TrackChain[];
  freight?: Freight;
  train?: Train;
  engine?: EngineKind;
  theme?: 'christmas';
}
export type Selection =
  | { type: 'track'; route: number; index: number }
  | { type: 'scenery'; index: number }
  | { type: 'engine' }
  | { type: 'car'; id: string }
  | { type: 'bus'; route: number; index: number };

export function sameSelection(a: Selection, b: Selection | null) {
  return (
    a.type === b?.type &&
    (!('index' in a) || ('index' in b && a.index === b.index)) &&
    (!('route' in a) || ('route' in b && a.route === b.route)) &&
    (!('id' in a) || ('id' in b && a.id === b.id))
  );
}

export const origin: Pose = { x: 180, z: 0, heading: -Math.PI / 2 };

export function starterLayout(christmas = false): Layout {
  const town: Layout = {
    version: 1,
    segments: [
      { kind: 'left', variant: 'classic' },
      { kind: 'straight', variant: 'classic' },
      { kind: 'left', variant: 'classic' },
      { kind: 'left', variant: 'meadow' },
      { kind: 'straight', variant: 'classic' },
    ],
    scenery: [
      { kind: 'station', x: 0, z: -149 },
      { kind: 'tree', x: -135, z: -137 },
      { kind: 'tree', x: 76, z: -8 },
    ],
  };
  if (christmas) {
    town.theme = 'christmas';
    town.engine = 'santa-sleigh';
    town.segments = town.segments.map((piece) => ({ ...piece, variant: 'christmas' }));
    town.scenery = [
      { kind: 'christmas-tree', x: 0, z: -24 },
      { kind: 'christmas-presents', x: 16, z: 41 },
      { kind: 'gingerbread-cottage', x: -93, z: 9 },
      { kind: 'christmas-station', x: 76, z: -163 },
      { kind: 'snowman', x: 91, z: 45, heading: -Math.PI / 8 },
      { kind: 'christmas-presents', x: -49, z: 53, heading: Math.PI / 8 },
    ];
  }
  return town;
}

function isPose(value: unknown): value is Pose {
  if (!value || typeof value !== 'object') return false;
  const pose = value as Partial<Pose>;
  return [pose.x, pose.z, pose.heading].every(Number.isFinite);
}

function isSegments(value: unknown): value is Segment[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (segment, index) =>
        segment &&
        TRACK_KINDS.includes(segment.kind) &&
        TRACK_VARIANTS.includes(segment.variant) &&
        (index === 0 ||
          endElevation(value[index - 1].kind, 'exit') === endElevation(segment.kind, 'start')) &&
        (segment.feature === undefined ||
          (segment.kind === 'straight' && TRACK_FEATURES.includes(segment.feature))),
    )
  );
}

export function isLayout(value: unknown): value is Layout {
  if (!value || typeof value !== 'object') return false;
  const data = value as Partial<Layout>;
  return (
    data.version === 1 &&
    (data.start === undefined || isPose(data.start)) &&
    isSegments(data.segments) &&
    (data.tracks === undefined ||
      (Array.isArray(data.tracks) &&
        data.tracks.every(
          (track) => track && isPose(track.start) && isSegments(track.segments),
        ))) &&
    Array.isArray(data.scenery) &&
    data.scenery.every(
      (s) =>
        s &&
        SCENERY_KINDS.includes(s.kind) &&
        Number.isFinite(s.x) &&
        Number.isFinite(s.z) &&
        (s.heading === undefined || Number.isFinite(s.heading)),
    ) &&
    (data.theme === undefined || data.theme === 'christmas') &&
    (data.engine === undefined || data.engine === 'engine' || data.engine === 'santa-sleigh') &&
    (data.train === undefined || isTrain(data.train)) &&
    (data.freight === undefined ||
      (!!data.freight &&
        ['coach', 'wagon'].includes(data.freight.car) &&
        ['farm', 'wagon', 'station'].includes(data.freight.milk)))
  );
}

/** Precompute placements and arc lengths once per edit, independent of the frame rate. */
export function measureRoute(segments: Segment[], start = origin) {
  let exit = start;
  let length = 0;
  const spans = segments.map((segment) => {
    const start = exit;
    const offset = length;
    exit = advance(start, segment.kind);
    length += trackLength(segment.kind);
    return { ...segment, start, offset, end: length };
  });
  const closed =
    endElevation(segments[0].kind, 'start') ===
      endElevation(segments[segments.length - 1].kind, 'exit') &&
    Math.hypot(exit.x - start.x, exit.z - start.z) < 0.01 &&
    Math.cos(exit.heading - start.heading) > 0.99999;
  return { spans, start, exit, length, closed };
}
export type Route = ReturnType<typeof measureRoute>;

export function routesOf(layout: Layout): Route[] {
  return [
    measureRoute(layout.segments, layout.start),
    ...(layout.tracks ?? []).map((chain) => measureRoute(chain.segments, chain.start)),
  ];
}

export function replaceRoute(layout: Layout, routeIndex: number, chain: TrackChain | null): Layout {
  const tracks: TrackChain[] = [
    { start: layout.start ?? origin, segments: layout.segments },
    ...(layout.tracks ?? []),
  ];
  if (!Number.isInteger(routeIndex) || routeIndex < 0 || routeIndex > tracks.length) return layout;
  if (chain && !chain.segments.length) return layout;
  if (chain) tracks.splice(routeIndex, 1, chain);
  else {
    if (tracks.length === 1 || routeIndex === tracks.length) return layout;
    tracks.splice(routeIndex, 1);
  }
  const [main, ...additional] = tracks;
  const next = { ...layout, segments: main.segments };
  if (main.start !== origin || layout.start !== undefined) next.start = main.start;
  if (additional.length) next.tracks = additional;
  else delete next.tracks;
  return next;
}

export function poseOnRoute(route: Route, travel: number) {
  const d = route.closed
    ? ((travel % route.length) + route.length) % route.length
    : Math.max(0, Math.min(travel, route.length));
  let lo = 0;
  let hi = route.spans.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (route.spans[mid].end < d) lo = mid + 1;
    else hi = mid;
  }
  const span = route.spans[lo];
  const distance = d - span.offset;
  return {
    ...transformPose(span.start, sampleTrack(span.kind, distance)),
    elevation: trackElevation(span.kind, distance),
  };
}
