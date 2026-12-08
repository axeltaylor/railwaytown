import {
  advance,
  DECK_HEIGHT,
  endElevation,
  isCurve,
  isValley,
  TRACK_KINDS,
  TURN_RADIUS,
  trackLength,
  type TrackKind,
} from '../track/path';
import { routesOf, type Layout, type Route } from './layout';
import { capHeight, capPlacement, clearsScenery, posesMatch } from './placement';

const MAX_PIECES = 40;
const MAX_PLACEMENT_CHECKS = 6000;
const HEADINGS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const;
const QUARTER_TURN = Math.PI / 2;
const HEIGHTS = [0, DECK_HEIGHT / 2, DECK_HEIGHT];
const CONNECTOR_COUNT = HEADINGS.length * HEIGHTS.length;

type State = { x: number; z: number; heading: number; height: number };

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

function connectorIndex(heading: number, height: number) {
  return heading * HEIGHTS.length + HEIGHTS.indexOf(height);
}

const UNIT = [TURN_RADIUS, ...TRACK_KINDS.filter((kind) => !isCurve(kind)).map(trackLength)].reduce(
  greatestCommonDivisor,
);
const MOVES = HEADINGS.flatMap(([cos, sin], heading) =>
  HEIGHTS.map((height) =>
    // Valleys have the same route as a straight but need more space. Leave
    // decorative mountain pieces to the child's explicit choices.
    TRACK_KINDS.filter((kind) => !isValley(kind) && endElevation(kind, 'start') === height).map(
      (kind) => {
        const pose = advance({ x: 0, z: 0, heading: 0 }, kind);
        return {
          kind,
          x: Math.round((pose.x * cos - pose.z * sin) / UNIT),
          z: Math.round((pose.x * sin + pose.z * cos) / UNIT),
          heading: (heading + Math.round(pose.heading / QUARTER_TURN) + 4) % 4,
          height: endElevation(kind, 'exit'),
        };
      },
    ),
  ),
);
const MAX_STEP = Math.max(
  ...MOVES.flat().map((move) => Math.max(Math.abs(move.x), Math.abs(move.z))),
);
const LIMIT = MAX_STEP * MAX_PIECES;
const WIDTH = 2 * LIMIT + 1;
const ROW = WIDTH * CONNECTOR_COUNT;

function key(x: number, z: number, connector: number) {
  return (x + LIMIT) * ROW + (z + LIMIT) * CONNECTOR_COUNT + connector;
}

const reverseSteps = MOVES.map((_, connector) =>
  MOVES.flatMap((moves, previous) =>
    moves
      .filter((move) => connectorIndex(move.heading, move.height) === connector)
      .map((move) => -move.x * ROW - move.z * CONNECTOR_COUNT + previous - connector),
  ),
);

/** A lazy reverse BFS gives the exact remaining piece count when ignoring obstacles. */
function distanceTable(startHeight: number) {
  const distances = new Uint8Array(WIDTH * ROW);
  const goal = key(0, 0, connectorIndex(0, startHeight));
  let frontier = [goal];
  let depth = 0;
  distances[goal] = 1;
  return {
    grow() {
      depth++;
      const next: number[] = [];
      for (const cell of frontier) {
        for (const move of reverseSteps[cell % CONNECTOR_COUNT]) {
          const parent = cell + move;
          if (distances[parent] !== 0) continue;
          distances[parent] = depth + 1;
          next.push(parent);
        }
      }
      frontier = next;
    },
    get({ x, z, heading, height }: State) {
      if (Math.abs(x) > LIMIT || Math.abs(z) > LIMIT) return Infinity;
      const distance = distances[key(x, z, connectorIndex(heading, height))];
      return distance === 0 ? Infinity : distance - 1;
    },
  };
}

function endpoint(route: Route): State {
  const dx = route.exit.x - route.start.x;
  const dz = route.exit.z - route.start.z;
  const cos = Math.cos(route.start.heading);
  const sin = Math.sin(route.start.heading);
  return {
    x: Math.round((dx * cos + dz * sin) / UNIT),
    z: Math.round((dz * cos - dx * sin) / UNIT),
    heading: ((Math.round((route.exit.heading - route.start.heading) / QUARTER_TURN) % 4) + 4) % 4,
    height: capHeight(route, 'exit'),
  };
}

function extend(route: Route, kind: TrackKind, exit: Route['exit']): Route {
  const length = route.length + trackLength(kind);
  return {
    ...route,
    exit,
    length,
    closed:
      endElevation(kind, 'exit') === capHeight(route, 'start') && posesMatch(exit, route.start),
    spans: [
      ...route.spans,
      { kind, variant: 'classic', start: route.exit, offset: route.length, end: length },
    ],
  };
}

/** Return the shortest legal completion, in order from the exit of the selected route. */
export function findClosure(layout: Layout, routeIndex: number): TrackKind[] | null {
  const routes = routesOf(layout);
  const route = routes[routeIndex];
  if (!route || route.closed) return null;
  const initial = endpoint(route);
  if (Math.max(Math.abs(initial.x), Math.abs(initial.z)) > LIMIT) return null;

  const foreign = routes.filter((_, i) => i !== routeIndex);
  const foreignStarts = foreign.filter((route) => !route.closed).map((route) => route.start);
  const path: TrackKind[] = [];
  const canFollow = (open: Route, kind: TrackKind, exit: Route['exit']) =>
    !foreignStarts.some((start) => posesMatch(exit, start)) &&
    clearsScenery(open.exit, kind, layout.scenery) &&
    capPlacement([open, ...foreign], kind, { route: 0, end: 'exit' }).valid;
  const initialMoves = MOVES[connectorIndex(initial.heading, initial.height)];
  const firstMoves = new Set(
    initialMoves
      .map(({ kind }) => kind)
      .filter((kind) => canFollow(route, kind, advance(route.exit, kind))),
  );
  if (!firstMoves.size) return null;

  const distances = distanceTable(capHeight(route, 'start'));
  let checked = initialMoves.length;

  function search(state: State, open: Route, remaining: number): boolean {
    if (open.closed) return true;
    if (remaining === 0 || distances.get(state) > remaining) return false;
    for (const { kind, x, z, heading, height } of MOVES[
      connectorIndex(state.heading, state.height)
    ]) {
      const next = { x: state.x + x, z: state.z + z, heading, height };
      if (distances.get(next) >= remaining) continue;
      const exit = advance(open.exit, kind);
      if (open === route) {
        if (!firstMoves.has(kind)) continue;
      } else {
        if (checked >= MAX_PLACEMENT_CHECKS) return false;
        checked++;
        if (!canFollow(open, kind, exit)) continue;
      }
      const extended = extend(open, kind, exit);
      path.push(kind);
      if (search(next, extended, remaining - 1)) return true;
      path.pop();
    }
    return false;
  }

  for (let depth = 1; depth <= MAX_PIECES && checked < MAX_PLACEMENT_CHECKS; depth++) {
    distances.grow();
    if (search(initial, route, depth)) return path;
  }
  return null;
}
