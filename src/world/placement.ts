import {
  connectorContour,
  CROSSING_HALF_WIDTH,
  CROSSING_ROAD_END,
  END_LENGTH,
  HALF_WIDTH,
  HILL_HALF_DEPTH,
  PORTAL_HALF_WIDTH,
  JOIN_GAP,
  TUNNEL_HALF_DEPTH,
  TUNNEL_HALF_WIDTH,
  VALLEY_HALF_WIDTH,
  VALLEY_TAPER,
  valleyHalfWidth,
} from '../track/dimensions';
import {
  advance,
  endElevation,
  BASIC_TRACK_KINDS,
  DECK_HEIGHT,
  isCurve,
  isGroundTrack,
  isDeck,
  isValley,
  sampleTrack,
  trackLength,
  transformPose,
  turnHeading,
  type Pose,
  type TrackFeature,
  type TrackKind,
  type Variant,
} from '../track/path';
import {
  canRotateScenery,
  replaceRoute,
  sceneryPose,
  routesOf,
  type Layout,
  type Prop,
  type Route,
  type TrackChain,
} from './layout';

export type TrackEnd = 'start' | 'exit';
export type Cap = { route: number; end: TrackEnd };
export type TrackPlacement = { start: Pose; valid: boolean; cap?: Cap };

type Point = Pick<Pose, 'x' | 'z'>;
type Span = Pick<Route['spans'][number], 'start' | 'kind' | 'feature'>;
type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
type Polygon = { points: Point[]; bounds: Bounds };
type Body = { strips: Polygon[]; bounds: Bounds };

const MAGNET_RADIUS = 30;
const MIN_TIP_ALIGNMENT = Math.cos(Math.PI / 5);
const footprints = new WeakMap<Route, { bodies: Body[]; tongue: Polygon[]; features: Polygon[] }>();
const spanBodies = new WeakMap<Span, Body>();

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

export function posesMatch(a: Pose, b: Pose) {
  return distance(a, b) < 0.01 && Math.cos(a.heading - b.heading) > 0.99999;
}

function alignedStart(target: Pose, local: Pose): Pose {
  const heading = target.heading - local.heading;
  return transformPose({ ...target, heading }, { x: -local.x, z: -local.z, heading: 0 });
}

/** The new piece's entry pose, with its tongue always pointing along the route. */
export function placementStart(route: Route, kind: TrackKind, end: TrackEnd): Pose {
  if (end === 'exit') return route.exit;
  return alignedStart(route.start, sampleTrack(kind, trackLength(kind)));
}

function bounds(points: Point[]): Bounds {
  return {
    minX: Math.min(...points.map((p) => p.x)),
    maxX: Math.max(...points.map((p) => p.x)),
    minZ: Math.min(...points.map((p) => p.z)),
    maxZ: Math.max(...points.map((p) => p.z)),
  };
}

function polygon(points: Point[]): Polygon {
  return { points, bounds: bounds(points) };
}

function rectangle(pose: Pose, minX: number, maxX: number, minZ: number, maxZ: number) {
  return polygon(
    [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
    ].map(([x, z]) => transformPose(pose, { x, z, heading: 0 })),
  );
}

function boxesOverlap(a: Bounds, b: Bounds) {
  return a.minX < b.maxX && b.minX < a.maxX && a.minZ < b.maxZ && b.minZ < a.maxZ;
}

function polygonsOverlap(a: Polygon, b: Polygon) {
  if (!boxesOverlap(a.bounds, b.bounds)) return false;
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.points.length; i++) {
      const p = shape.points[i];
      const q = shape.points[(i + 1) % shape.points.length];
      const axisX = p.z - q.z;
      const axisZ = q.x - p.x;
      const pa = a.points.map((point) => point.x * axisX + point.z * axisZ);
      const pb = b.points.map((point) => point.x * axisX + point.z * axisZ);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  }
  return true;
}

// Sweep the track's width between cross-sections. Closely spaced sections keep
// the curved footprint accurate while giving each strip a convex overlap test.
function body({ start, kind }: Span): Body {
  const sections = isCurve(kind) ? 32 : 1;
  const length = trackLength(kind);
  const valley = isValley(kind);
  const distances = Array.from({ length: sections + 1 }, (_, step) => (length * step) / sections);
  if (valley) {
    distances.push(
      END_LENGTH,
      END_LENGTH + VALLEY_TAPER,
      length - END_LENGTH - VALLEY_TAPER,
      length - END_LENGTH,
    );
    distances.sort((a, b) => a - b);
  }
  const edges = [...new Set(distances)].map((s) => {
    const pose = transformPose(start, sampleTrack(kind, s));
    const trim = s === 0 ? JOIN_GAP : s === length ? -JOIN_GAP : 0;
    const halfWidth = valley ? valleyHalfWidth(s, length) : HALF_WIDTH;
    return [-halfWidth, halfWidth].map((z) => transformPose(pose, { x: trim, z, heading: 0 }));
  });
  const strips = edges
    .slice(1)
    .map((current, i) => polygon([edges[i][0], edges[i][1], current[1], current[0]]));
  if (kind === 'hill-bridge')
    strips.push(rectangle(start, 5, length - 5, -HILL_HALF_DEPTH, HILL_HALF_DEPTH));
  return { strips, bounds: bounds(strips.flatMap((strip) => strip.points)) };
}

function tongue(exit: Pose) {
  const points = connectorContour(false).map(([x, z]) => transformPose(exit, { x, z, heading: 0 }));
  // The head and neck are separately convex.
  const end = points.length - 1;
  return [
    polygon([points[0], points[1], points[end - 1], points[end]]),
    polygon(points.slice(1, end)),
  ];
}

function overlapAny(a: Polygon[], b: Polygon[]) {
  return a.some((left) => b.some((right) => polygonsOverlap(left, right)));
}

const sceneryFootprints = new WeakMap<readonly Prop[], Polygon[]>();

function sceneryShape(prop: Prop) {
  const { kind } = prop;
  const pose = sceneryPose(prop);
  switch (kind) {
    case 'tree':
    case 'christmas-tree':
    case 'pond': {
      const rx = kind === 'tree' ? 19.5 : kind === 'christmas-tree' ? 37.5 : 28;
      const rz = kind === 'pond' ? 21.3 : rx;
      return [
        polygon(
          Array.from({ length: 16 }, (_, i) =>
            transformPose(pose, {
              x: rx * Math.cos((i * Math.PI) / 8),
              z: rz * Math.sin((i * Math.PI) / 8),
              heading: 0,
            }),
          ),
        ),
      ];
    }
    case 'station':
      return [rectangle(pose, -55, 55, -24.6, 23.4), rectangle(pose, -19, 19, 18.4, 31)];
    case 'christmas-station':
      return [rectangle(pose, -58.4, 58.4, -24.6, 23.4), rectangle(pose, -19, 19, 18.4, 31)];
    case 'pasture':
      return [rectangle(pose, -36, 36, -24, 24)];
    case 'water-tower':
      return [rectangle(pose, -19.5, 19.5, -19, 23)];
    case 'cottage':
      return [rectangle(pose, -27.2, 27.2, -20, 20)];
    case 'christmas-presents':
      return [rectangle(pose, -24, 24, -17, 17)];
    case 'snowman':
      return [rectangle(pose, -17, 17, -19, 19)];
    case 'gingerbread-cottage':
      return [rectangle(pose, -27.2, 27.2, -21, 21)];
  }
}

function sceneryShapes(scenery: readonly Prop[]) {
  const cached = sceneryFootprints.get(scenery);
  if (cached) return cached;
  const shapes = scenery.flatMap(sceneryShape);
  sceneryFootprints.set(scenery, shapes);
  return shapes;
}

export function trackFeaturePose(span: Route['spans'][number]) {
  return transformPose(span.start, sampleTrack(span.kind, (span.end - span.offset) / 2));
}

function featureShape(span: Route['spans'][number], feature: TrackFeature) {
  const pose = trackFeaturePose(span);
  const x = feature === 'tunnel' ? TUNNEL_HALF_DEPTH : CROSSING_HALF_WIDTH + 1;
  const z = feature === 'tunnel' ? TUNNEL_HALF_WIDTH : CROSSING_ROAD_END;
  return rectangle(pose, -x, x, -z, z);
}

export function featurePlacement(
  routes: Route[],
  scenery: Prop[],
  feature: TrackFeature,
  point: Point,
) {
  let nearest: { route: number; index: number } | undefined;
  let gap = MAGNET_RADIUS;
  routes.forEach((route, routeIndex) => {
    route.spans.forEach((span, index) => {
      if (span.kind !== 'straight') return;
      const center = trackFeaturePose(span);
      const local = transformPose(
        { x: 0, z: 0, heading: -center.heading },
        { x: point.x - center.x, z: point.z - center.z, heading: 0 },
      );
      const distance = Math.hypot(
        Math.max(0, Math.abs(local.x) - (span.end - span.offset) / 2),
        local.z,
      );
      if (distance < gap) {
        nearest = { route: routeIndex, index };
        gap = distance;
      }
    });
  });
  if (!nearest) return;
  return {
    ...nearest,
    span: routes[nearest.route].spans[nearest.index],
    valid:
      !routes[nearest.route].spans[nearest.index].feature &&
      fitsFeature(routes, scenery, feature, nearest.route, nearest.index),
  };
}

export function fitsFeature(
  routes: Route[],
  scenery: Prop[],
  feature: TrackFeature,
  route: number,
  index: number,
) {
  const span = routes[route].spans[index];
  const shape = featureShape(span, feature);
  return (
    span.kind === 'straight' &&
    !overlapAny([shape], sceneryShapes(scenery)) &&
    routes.every((line, routeIndex) => {
      const footprint = routeFootprint(line);
      return (
        !overlapAny([shape], footprint.tongue) &&
        line.spans.every(
          (other, i) =>
            !other.feature ||
            (routeIndex === route && i === index) ||
            !polygonsOverlap(shape, featureShape(other, other.feature)),
        ) &&
        footprint.bodies.every(
          (body, i) => (routeIndex === route && i === index) || !overlapAny([shape], body.strips),
        )
      );
    })
  );
}

export function canPlaceScenery(routes: Route[], scenery: Prop[], prop: Prop) {
  const shapes = sceneryShape(prop);
  const legacy = isLegacyScenery(prop);
  return (
    !overlapAny(
      shapes,
      sceneryShapes(legacy ? scenery.filter((item) => !isLegacyScenery(item)) : scenery),
    ) &&
    routes.every((route) => {
      const footprint = routeFootprint(route);
      return (
        !overlapAny(shapes, footprint.features) &&
        (legacy || !overlapAny(shapes, footprint.tongue)) &&
        footprint.bodies.every(
          (body, i) =>
            (legacy && isGroundTrack(route.spans[i].kind)) || !overlapAny(shapes, body.strips),
        )
      );
    })
  );
}

export function rotateScenery(layout: Layout, routes: Route[], index: number): Layout {
  const prop = layout.scenery[index];
  if (!prop || !canRotateScenery(prop.kind)) return layout;
  const turned = { ...prop, heading: turnHeading(sceneryPose(prop).heading) };
  const others = layout.scenery.filter((_, i) => i !== index);
  if (!canPlaceScenery(routes, others, turned)) return layout;
  return { ...layout, scenery: layout.scenery.map((item, i) => (i === index ? turned : item)) };
}

export function isLegacyScenery({ kind }: Pick<Prop, 'kind'>) {
  return kind === 'tree' || kind === 'station';
}

/** Automatic routes keep the child's town clear as well as respecting track connectors. */
export function clearsScenery(start: Pose, kind: TrackKind, scenery: readonly Prop[]) {
  if (!scenery.length) return true;
  const reach = trackLength(kind) + (isValley(kind) ? VALLEY_HALF_WIDTH : HALF_WIDTH);
  const area = {
    minX: start.x - reach,
    maxX: start.x + reach,
    minZ: start.z - reach,
    maxZ: start.z + reach,
  };
  const nearby = sceneryShapes(scenery).filter((shape) => boxesOverlap(area, shape.bounds));
  if (!nearby.length) return true;
  return (
    !overlapAny(body({ start, kind }).strips, nearby) &&
    !overlapAny(tongue(advance(start, kind)), nearby)
  );
}

// A station's low boarding step can already sit against the side of a straight.
// Keep that existing platform connection when the same track changes height.
export function clearsHeightEdit(start: Pose, kind: TrackKind, scenery: readonly Prop[]) {
  if (isCurve(kind)) return clearsScenery(start, kind, scenery);
  const obstacles = scenery.filter((prop) => {
    if (prop.kind !== 'station') return true;
    const heading = prop.heading ?? 0;
    if (Math.abs(Math.sin(start.heading - heading)) > 0.001) return true;
    const platformSide =
      -(start.x - prop.x) * Math.sin(heading) + (start.z - prop.z) * Math.cos(heading);
    // The station walls occupy the inner 18 mm of its platform.
    return platformSide < 18 + HALF_WIDTH;
  });
  return clearsScenery(start, kind, obstacles);
}

function routeFootprint(route: Route) {
  const cached = footprints.get(route);
  if (cached) return cached;
  const bodies = route.spans.map((span) => {
    const cached = spanBodies.get(span);
    if (cached) return cached;
    const footprint = body(span);
    spanBodies.set(span, footprint);
    return footprint;
  });
  const features = route.spans.flatMap((span) =>
    span.feature ? [featureShape(span, span.feature)] : [],
  );
  const stored = { bodies, tongue: route.closed ? [] : tongue(route.exit), features };
  footprints.set(route, stored);
  return stored;
}

export function capHeight(route: Route, end: TrackEnd) {
  const span = route.spans[end === 'start' ? 0 : route.spans.length - 1];
  return endElevation(span.kind, end);
}

export function capKinds(route: Route, end: TrackEnd): readonly TrackKind[] {
  const height = capHeight(route, end);
  if (height === DECK_HEIGHT / 2)
    return end === 'exit' ? ['hill-up-high', 'hill-down-low'] : ['hill-up-low', 'hill-down-high'];
  return height === 0
    ? BASIC_TRACK_KINDS
    : ['viaduct', 'hill-bridge', end === 'exit' ? 'ramp-down' : 'ramp-up'];
}

function fitsCap(route: Route, end: TrackEnd, kind: TrackKind) {
  return capHeight(route, end) === endElevation(kind, end === 'start' ? 'exit' : 'start');
}

// A plain ground straight may cross a deck only through its clear opening.
// Keep both ground connectors beyond the portal so adjoining pieces stay clear.
function passesUnder(deck: Span, lower: Span) {
  if (!isDeck(deck.kind) || lower.kind !== 'straight' || lower.feature) return false;
  const delta = lower.start.heading - deck.start.heading;
  if (Math.abs(Math.cos(delta)) > 0.001) return false;
  const center = transformPose(deck.start, { x: trackLength(deck.kind) / 2, z: 0, heading: 0 });
  const dx = center.x - lower.start.x,
    dz = center.z - lower.start.z;
  const lateral = -dx * Math.sin(lower.start.heading) + dz * Math.cos(lower.start.heading);
  const along = dx * Math.cos(lower.start.heading) + dz * Math.sin(lower.start.heading);
  const depth = deck.kind === 'hill-bridge' ? HILL_HALF_DEPTH : HALF_WIDTH;
  return (
    Math.abs(lateral) + HALF_WIDTH + 1 <= PORTAL_HALF_WIDTH &&
    along > depth + 15 &&
    along < trackLength(lower.kind) - depth - 15
  );
}

export function canPlace(routes: Route[], candidate: Span) {
  const candidateBody = body(candidate);
  const candidateExit = advance(candidate.start, candidate.kind);
  const candidateTongue = tongue(candidateExit);
  return routes.every((route) => {
    for (const end of ['start', 'exit'] as const) {
      if (
        posesMatch(route[end], end === 'exit' ? candidate.start : candidateExit) &&
        !fitsCap(route, end, candidate.kind)
      )
        return false;
    }
    const existing = routeFootprint(route);
    if (
      overlapAny(existing.features, candidateBody.strips) ||
      overlapAny(existing.features, candidateTongue)
    )
      return false;
    if (
      !posesMatch(candidate.start, route.exit) &&
      overlapAny(existing.tongue, candidateBody.strips)
    )
      return false;
    if (overlapAny(existing.tongue, candidateTongue)) return false;
    const connectsToStart = !route.closed && posesMatch(candidateExit, route.start);
    return existing.bodies.every((spanBody, i) => {
      if (
        boxesOverlap(candidateBody.bounds, spanBody.bounds) &&
        overlapAny(candidateBody.strips, spanBody.strips) &&
        !passesUnder(candidate, route.spans[i]) &&
        !passesUnder(route.spans[i], candidate)
      ) {
        return false;
      }
      return (connectsToStart && i === 0) || !overlapAny(candidateTongue, spanBody.strips);
    });
  });
}

export function capPlacement(
  routes: Route[],
  kind: TrackKind,
  cap: Cap,
  scenery: Prop[] = [],
): TrackPlacement {
  const route = routes[cap.route];
  const start = route ? placementStart(route, kind, cap.end) : { x: 0, z: 0, heading: 0 };
  return {
    start,
    cap,
    valid: Boolean(
      route &&
      !route.closed &&
      fitsCap(route, cap.end, kind) &&
      canPlace(routes, { start, kind }) &&
      clearsScenery(start, kind, scenery),
    ),
  };
}

export function canExtend(route: Route, kind: TrackKind, end: TrackEnd): boolean {
  return capPlacement([route], kind, { route: 0, end }).valid;
}

export function canRotateTrack(route: Route): boolean {
  return route.spans.length === 1 && !route.spans[0].feature;
}

export function rotateLooseTrack(layout: Layout, routes: Route[], routeIndex: number): Layout {
  const route = routes[routeIndex];
  if (!route || !canRotateTrack(route)) return layout;
  const { kind, variant } = route.spans[0];
  const middle = sampleTrack(kind, trackLength(kind) / 2);
  const center = transformPose(route.start, middle);
  const heading = turnHeading(route.start.heading);
  const start = alignedStart({ ...center, heading: heading + middle.heading }, middle);
  const others = routes.filter((_, i) => i !== routeIndex);
  const scenery = isGroundTrack(kind)
    ? layout.scenery.filter((item) => !isLegacyScenery(item))
    : layout.scenery;
  if (
    !canPlace(others, { start, kind }) ||
    !clearsScenery(start, kind, scenery) ||
    matchingCaps(others, kind, start).length
  )
    return layout;
  return replaceRoute(layout, routeIndex, { start, segments: [{ kind, variant }] });
}

export function freePlacement(
  routes: Route[],
  kind: TrackKind,
  point: Point,
  heading: number,
  scenery: Prop[] = [],
): TrackPlacement {
  const middle = sampleTrack(kind, trackLength(kind) / 2);
  const start = alignedStart({ ...point, heading: heading + middle.heading }, middle);
  const exit = advance(start, kind);
  let nearest: Cap | undefined;
  let bestDistance = MAGNET_RADIUS;
  let directlyTargeted = false;
  routes.forEach((route, index) => {
    if (route.closed) return;
    for (const end of ['start', 'exit'] as const) {
      const target = route[end];
      const cursorDistance = distance(point, target);
      const tip = end === 'start' ? exit : start;
      const isDirect = cursorDistance < MAGNET_RADIUS;
      if (!isDirect && !fitsCap(route, end, kind)) continue;
      if (
        !isDirect &&
        (directlyTargeted || Math.cos(tip.heading - target.heading) < MIN_TIP_ALIGNMENT)
      )
        continue;
      const gap = isDirect ? cursorDistance : distance(tip, target);
      if ((isDirect && !directlyTargeted) || gap < bestDistance) {
        nearest = { route: index, end };
        directlyTargeted = isDirect;
        bestDistance = gap;
      }
    }
  });
  if (nearest) return capPlacement(routes, kind, nearest, scenery);
  // Center the loose piece in the portal when the pointer approaches from either level.
  let crossingStart = start;
  let gap = MAGNET_RADIUS;
  for (const route of routes) {
    for (const span of route.spans) {
      if (
        !(isDeck(kind) && span.kind === 'straight' && !span.feature) &&
        !(kind === 'straight' && isDeck(span.kind))
      )
        continue;
      const center = trackFeaturePose(span);
      const separation = distance(point, center);
      if (separation >= gap) continue;
      const perpendicular = center.heading + Math.PI / 2;
      const direction =
        Math.cos(heading - perpendicular) < -0.001 ? perpendicular + Math.PI : perpendicular;
      crossingStart = alignedStart({ ...center, heading: direction }, middle);
      gap = separation;
    }
  }
  if (crossingStart !== start) {
    const join = matchingCaps(routes, kind, crossingStart)[0];
    if (join) return capPlacement(routes, kind, join, scenery);
  }
  return {
    start: crossingStart,
    valid:
      canPlace(routes, { start: crossingStart, kind }) &&
      clearsScenery(crossingStart, kind, scenery),
  };
}

export function placeTrack(
  layout: Layout,
  routes: Route[],
  kind: TrackKind,
  placement: TrackPlacement,
  variant: Variant = 'classic',
): Layout {
  const scenery = isGroundTrack(kind)
    ? layout.scenery.filter((item) => !isLegacyScenery(item))
    : layout.scenery;
  const verified = placement.cap ? capPlacement(routes, kind, placement.cap, scenery) : placement;
  if (
    !verified.valid ||
    (!verified.cap &&
      (!canPlace(routes, { start: verified.start, kind }) ||
        !clearsScenery(verified.start, kind, scenery)))
  )
    return layout;
  const { start } = verified;
  const joins = matchingCaps(routes, kind, start);
  const before = joins.find((cap) => cap.end === 'exit')?.route ?? -1;
  const after = joins.find((cap) => cap.end === 'start')?.route ?? -1;
  const piece = { kind, variant };
  const chain: TrackChain =
    before >= 0
      ? {
          start: routes[before].start,
          segments: [
            ...(before === 0 ? layout.segments : layout.tracks![before - 1].segments),
            piece,
          ],
        }
      : { start, segments: [piece] };
  if (after >= 0 && after !== before) {
    chain.segments.push(...(after === 0 ? layout.segments : layout.tracks![after - 1].segments));
  }
  if (before >= 0 && after >= 0 && before !== after) {
    return replaceRoute(
      replaceRoute(layout, Math.max(before, after), null),
      Math.min(before, after),
      chain,
    );
  }
  const attached = Math.max(before, after);
  return replaceRoute(layout, attached >= 0 ? attached : routes.length, chain);
}

/** Every connection this pose makes, including both ends of a bridge or the last piece of a loop. */
export function matchingCaps(routes: Route[], kind: TrackKind, start: Pose): Cap[] {
  const exit = advance(start, kind);
  const caps: Cap[] = [];
  routes.forEach((route, index) => {
    if (route.closed) return;
    if (fitsCap(route, 'exit', kind) && posesMatch(route.exit, start))
      caps.push({ route: index, end: 'exit' });
    if (fitsCap(route, 'start', kind) && posesMatch(route.start, exit))
      caps.push({ route: index, end: 'start' });
  });
  return caps;
}

// Add the approaches as one edit. Recompute the second end because the first
// ramp may have connected the deck to a neighboring route.
export function addBridgeRamps(layout: Layout, routeIndex: number, variant: Variant = 'classic') {
  const routes = routesOf(layout);
  const deck = routes[routeIndex];
  if (!deck || deck.spans.length !== 1 || !isDeck(deck.spans[0].kind)) return layout;
  const entry = capPlacement(
    routes,
    'ramp-up',
    { route: routeIndex, end: 'start' },
    layout.scenery,
  );
  if (!entry.valid) return layout;
  const withEntry = placeTrack(layout, routes, 'ramp-up', entry, variant);
  const updated = routesOf(withEntry);
  const index = updated.findIndex(
    (line) =>
      !line.closed &&
      posesMatch(line.exit, deck.exit) &&
      line.spans.at(-1)?.kind === deck.spans[0].kind,
  );
  if (index < 0) return layout;
  const exit = capPlacement(updated, 'ramp-down', { route: index, end: 'exit' }, layout.scenery);
  if (!exit.valid) return layout;
  return placeTrack(withEntry, updated, 'ramp-down', exit, variant);
}
