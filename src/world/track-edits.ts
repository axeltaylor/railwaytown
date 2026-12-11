import {
  DECK_KINDS,
  DECK_HEIGHT,
  endElevation,
  isGroundTrack,
  isValley,
  valleyKind,
  trackShape,
  HILL_APPROACHES,
  TRACK_FEATURES,
  isDeck,
  type DeckKind,
  type Segment,
  type TrackFeature,
  type TrackKind,
  type ValleyKind,
} from '../track/path';
import { measureRoute, origin, replaceRoute, type Layout, type Route } from './layout';
import { canPlace, clearsHeightEdit, clearsScenery, fitsFeature, type TrackEnd } from './placement';

export type SwapChoice = ReturnType<typeof trackShape> | ValleyKind | TrackFeature | DeckKind;
type Change = { index: number; piece: Segment };
export type TrackEdit = { route: number; changes: Change[] };

export function applyTrackEdit(layout: Layout, edit: TrackEdit): Layout {
  const chain = edit.route === 0 ? layout : layout.tracks![edit.route - 1];
  const pieces = chain.segments.slice();
  for (const { index, piece } of edit.changes) pieces[index] = piece;
  return replaceRoute(layout, edit.route, { start: chain.start ?? origin, segments: pieces });
}

export function trackRemovalBlock(routes: Route[], line: number, index: number) {
  const { spans, closed } = routes[line];
  if (line === 0 && spans.length === 1) return 'keepTrack';
  if (!closed && index !== 0 && index !== spans.length - 1) return 'removeEndOnly';
}

export function removeTrack(layout: Layout, routes: Route[], line: number, index: number) {
  if (trackRemovalBlock(routes, line, index)) return layout;
  const route = routes[line];
  const pieces = line === 0 ? layout.segments : layout.tracks![line - 1].segments;
  if (pieces.length === 1) return replaceRoute(layout, line, null);
  // A loop has no physical ends. Start the remaining chain just after the gap
  // and wrap across the old seam so every surviving piece stays in place.
  if (route.closed)
    return replaceRoute(layout, line, {
      start: route.spans[(index + 1) % pieces.length].start,
      segments: [...pieces.slice(index + 1), ...pieces.slice(0, index)],
    });
  return replaceRoute(
    layout,
    line,
    index === 0
      ? { start: route.spans[1].start, segments: pieces.slice(1) }
      : { start: route.start, segments: pieces.slice(0, -1) },
  );
}

// Temporarily expose the two connectors of the piece being replaced so the
// normal placement checks can test the new body against both neighbors.
function fitsReplacement(
  layout: Layout,
  routes: Route[],
  line: number,
  index: number,
  kind: TrackKind,
  clearance = clearsScenery,
) {
  const route = routes[line];
  const span = route.spans[index];
  if (!clearance(span.start, kind, layout.scenery)) return false;
  const others = routes.filter((_, i) => i !== line);
  for (const part of [route.spans.slice(0, index), route.spans.slice(index + 1)]) {
    if (part.length) others.push(measureRoute(part, part[0].start));
  }
  return canPlace(others, { start: span.start, kind });
}

export function swapChoices(
  layout: Layout,
  routes: Route[],
  line: number,
  index: number,
): SwapChoice[] {
  const span = routes[line].spans[index];
  if (isDeck(span.kind))
    return DECK_KINDS.filter(
      (kind) => kind !== span.kind && fitsReplacement(layout, routes, line, index, kind),
    );
  if (isValley(span.kind)) {
    const plain = trackShape(span.kind);
    return fitsReplacement(layout, routes, line, index, plain) ? [plain] : [];
  }
  if (!isGroundTrack(span.kind)) return [];
  const valley = valleyKind(trackShape(span.kind));
  const fitsValley = fitsReplacement(layout, routes, line, index, valley);
  if (span.kind !== 'straight') return fitsValley ? [valley] : [];
  const choices: SwapChoice[] = span.feature ? ['straight'] : [];
  if (fitsValley) choices.push(valley);
  return [
    ...choices,
    ...TRACK_FEATURES.filter(
      (feature) =>
        feature !== span.feature && fitsFeature(routes, layout.scenery, feature, line, index),
    ),
  ];
}

export function swapTrack(
  layout: Layout,
  routes: Route[],
  route: number,
  index: number,
  choice: SwapChoice,
) {
  if (!swapChoices(layout, routes, route, index).includes(choice)) return layout;
  const { variant } = routes[route].spans[index];
  const piece: Segment =
    choice === 'crossing' || choice === 'tunnel'
      ? { kind: 'straight', feature: choice, variant }
      : { kind: choice, variant };
  return applyTrackEdit(layout, { route, changes: [{ index, piece }] });
}

// The previous playroom built hills with two half-height ramps on each side.
function lowerLegacyHill(route: Route, center: number): Change[] | undefined {
  const count = route.spans.length;
  if (
    !isDeck(route.spans[center].kind) ||
    count < 5 ||
    (!route.closed && (center < 2 || center + 2 >= count))
  )
    return;
  const [upLow, upHigh, downHigh, downLow] = HILL_APPROACHES;
  const profile = [upLow, upHigh, route.spans[center].kind, downHigh, downLow];
  const changes: Change[] = [];
  for (const [step, slope] of profile.entries()) {
    const index = (center + step - 2 + count) % count;
    const span = route.spans[index];
    if (span.kind !== slope) return;
    changes.push({ index, piece: { kind: 'straight', variant: span.variant } });
  }
  return changes;
}

function profileKind(kind: TrackKind, start: number, exit: number): TrackKind | undefined {
  if (
    isValley(kind) ||
    kind === 'ramp-up' ||
    kind === 'ramp-down' ||
    kind.startsWith('hill-up-') ||
    kind.startsWith('hill-down-')
  )
    return;
  if (![0, DECK_HEIGHT].includes(start) || ![0, DECK_HEIGHT].includes(exit)) return;
  const shape = trackShape(kind);
  if (start !== exit) return exit > start ? `${shape}-up` : `${shape}-down`;
  if (start === 0) return shape;
  return shape === 'straight' ? 'viaduct' : `${shape}-raised`;
}

export function heightAction(route: Route, index: number, end?: TrackEnd) {
  const span = route.spans[index];
  if (span.feature) return;
  if (end && (route.closed || index !== (end === 'start' ? 0 : route.spans.length - 1))) return;
  if (isGroundTrack(span.kind)) return 'Raise';
  const start = endElevation(span.kind, 'start');
  const exit = endElevation(span.kind, 'exit');
  if (!profileKind(span.kind, start, exit)) return;
  if (end) return endElevation(span.kind, end) === 0 ? 'Raise' : 'Lower';
  if (!route.closed && route.spans.length > 1) {
    if (index === 0 && !start) return 'Raise';
    if (index === route.spans.length - 1 && !exit) return 'Raise';
  }
  return 'Lower';
}

function hillSection(route: Route, center: number, end?: TrackEnd): Change[] | undefined {
  const action = heightAction(route, center, end);
  if (!action) return;
  const legacy = lowerLegacyHill(route, center);
  if (legacy) return legacy;
  const count = route.spans.length;
  const atStart = !route.closed && center === 0;
  const atExit = !route.closed && center === count - 1;
  const target = action === 'Raise' ? DECK_HEIGHT : 0;
  const changes: Change[] = [];
  function change(index: number, start: number, exit: number) {
    const span = route.spans[index];
    if (endElevation(span.kind, 'start') === start && endElevation(span.kind, 'exit') === exit)
      return true;
    const kind = profileKind(span.kind, start, exit);
    if (!kind || span.feature) return false;
    changes.push({ index, piece: { kind, variant: span.variant } });
    return true;
  }
  const span = route.spans[center];
  if (atStart || atExit) {
    // At a loose end only its exposed joint moves. A lone piece climbs towards its exit.
    let start = endElevation(span.kind, 'start');
    let exit = endElevation(span.kind, 'exit');
    if (end === 'start') start = target;
    else if (end === 'exit') exit = target;
    else if (atStart && atExit && action === 'Lower') {
      start = 0;
      exit = 0;
    } else if (atExit) exit = target;
    else start = target;
    if (!change(center, start, exit)) return;
  } else {
    const before = (center + count - 1) % count;
    const after = (center + 1) % count;
    if (
      !change(before, endElevation(route.spans[before].kind, 'start'), target) ||
      !change(center, target, target) ||
      !change(after, target, endElevation(route.spans[after].kind, 'exit'))
    )
      return;
  }
  return changes;
}

export function hillEdit(
  layout: Layout,
  routes: Route[],
  line: number,
  center: number,
  end?: TrackEnd,
): TrackEdit | undefined {
  const route = routes[line];
  const changes = hillSection(route, center, end);
  if (!changes) return;
  // Check against the finished profile, including mates across a closed loop's seam.
  const proposed = route.spans.map((span) => ({ ...span }));
  for (const { index, piece } of changes) Object.assign(proposed[index], piece);
  const updated = routes.slice();
  updated[line] = { ...route, spans: proposed };
  if (
    !changes.every(({ index, piece }) =>
      fitsReplacement(layout, updated, line, index, piece.kind, clearsHeightEdit),
    )
  )
    return;
  return { route: line, changes };
}
