import { END_LENGTH } from './dimensions';

export const BASIC_TRACK_KINDS = ['straight', 'left', 'right'] as const;
export const VALLEY_KINDS = ['valley', 'left-valley', 'right-valley'] as const;
export const DECK_KINDS = ['viaduct', 'hill-bridge'] as const;
export const TRAY_TRACK_KINDS = [
  ...BASIC_TRACK_KINDS,
  ...VALLEY_KINDS,
  'ramp-up',
  'ramp-down',
  ...DECK_KINDS,
] as const;
export const HILL_APPROACHES = [
  'hill-up-low',
  'hill-up-high',
  'hill-down-high',
  'hill-down-low',
] as const;
// In-place ramps keep the footprint of the track the child tapped.
export const IN_PLACE_KINDS = [
  'straight-up',
  'straight-down',
  'left-up',
  'left-down',
  'left-raised',
  'right-up',
  'right-down',
  'right-raised',
] as const;
export const TRACK_KINDS = [...TRAY_TRACK_KINDS, ...HILL_APPROACHES, ...IN_PLACE_KINDS] as const;
export type DeckKind = (typeof DECK_KINDS)[number];
export type ValleyKind = (typeof VALLEY_KINDS)[number];
export const DECK_HEIGHT = 68;
export const TRACK_VARIANTS = ['classic', 'meadow', 'alpine', 'winter', 'christmas'] as const;
export const TRACK_FEATURES = ['tunnel', 'crossing'] as const;

export type TrackKind = (typeof TRACK_KINDS)[number];
export type Variant = (typeof TRACK_VARIANTS)[number];
export type TrackFeature = (typeof TRACK_FEATURES)[number];
export type Pose = { x: number; z: number; heading: number };
export type Segment = { kind: TrackKind; variant: Variant; feature?: TrackFeature };

const STRAIGHT_LENGTH = 140;
export const TURN_RADIUS = 110;

export function isDeck(kind: TrackKind): kind is DeckKind {
  return kind === 'viaduct' || kind === 'hill-bridge';
}
export function isValley(kind: TrackKind): kind is ValleyKind {
  return kind === 'valley' || kind === 'left-valley' || kind === 'right-valley';
}
export function trackShape(kind: TrackKind): (typeof BASIC_TRACK_KINDS)[number] {
  if (kind.startsWith('left')) return 'left';
  if (kind.startsWith('right')) return 'right';
  return 'straight';
}
export function valleyKind(shape: (typeof BASIC_TRACK_KINDS)[number]): ValleyKind {
  return shape === 'straight' ? 'valley' : `${shape}-valley`;
}
export function isCurve(kind: TrackKind) {
  return trackShape(kind) !== 'straight';
}
export function isGroundTrack(kind: TrackKind) {
  // Only the narrow, plain ground pieces may share space with legacy scenery.
  return kind === 'straight' || kind === 'left' || kind === 'right';
}

export function endElevation(kind: TrackKind, end: 'start' | 'exit') {
  if (isDeck(kind) || kind.endsWith('-raised')) return DECK_HEIGHT;
  if (kind.endsWith('-up')) return end === 'exit' ? DECK_HEIGHT : 0;
  if (kind.endsWith('-down')) return end === 'start' ? DECK_HEIGHT : 0;
  switch (kind) {
    case 'hill-up-low':
      return end === 'exit' ? DECK_HEIGHT / 2 : 0;
    case 'hill-up-high':
      return end === 'exit' ? DECK_HEIGHT : DECK_HEIGHT / 2;
    case 'hill-down-high':
      return end === 'start' ? DECK_HEIGHT : DECK_HEIGHT / 2;
    case 'hill-down-low':
      return end === 'start' ? DECK_HEIGHT / 2 : 0;
    default:
      return 0;
  }
}

export function trackElevation(kind: TrackKind, distance: number) {
  const start = endElevation(kind, 'start');
  const exit = endElevation(kind, 'exit');
  if (start === exit) return start;
  // Flat landings give the socket and tongue a common horizontal mating surface.
  const t = Math.max(
    0,
    Math.min(1, (distance - END_LENGTH) / (trackLength(kind) - 2 * END_LENGTH)),
  );
  return start + (exit - start) * t * t * (3 - 2 * t);
}

export function turnHeading(heading: number): number {
  const fullTurn = 2 * Math.PI;
  const turned = ((heading % fullTurn) + Math.PI / 4) % fullTurn;
  return turned < 0 ? turned + fullTurn : turned;
}

export function trackLength(kind: TrackKind): number {
  if (isCurve(kind)) return (TURN_RADIUS * Math.PI) / 2;
  if (kind === 'ramp-up' || kind === 'ramp-down') return 200;
  return STRAIGHT_LENGTH;
}

export function sampleTrack(kind: TrackKind, distance: number): Pose {
  const s = Math.min(Math.max(0, distance), trackLength(kind));
  if (!isCurve(kind)) return { x: s, z: 0, heading: 0 };
  const angle = s / TURN_RADIUS;
  const sign = trackShape(kind) === 'right' ? 1 : -1;
  return {
    x: TURN_RADIUS * Math.sin(angle),
    z: sign * TURN_RADIUS * (1 - Math.cos(angle)),
    heading: sign * angle,
  };
}

export function transformPose(base: Pose, local: Pose): Pose {
  const cos = Math.cos(base.heading);
  const sin = Math.sin(base.heading);
  return {
    x: base.x + local.x * cos - local.z * sin,
    z: base.z + local.x * sin + local.z * cos,
    heading: base.heading + local.heading,
  };
}

export function advance(pose: Pose, kind: TrackKind): Pose {
  return transformPose(pose, sampleTrack(kind, trackLength(kind)));
}
