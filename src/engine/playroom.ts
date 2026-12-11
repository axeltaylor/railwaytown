import {
  hillEdit,
  heightAction,
  swapChoices,
  swapTrack,
  applyTrackEdit,
  removeTrack,
  trackRemovalBlock,
  type TrackEdit,
} from '../world/track-edits';
import type { Pose, TrackKind } from '../track';
import { isGroundTrack, isDeck, turnHeading, type TrackFeature } from '../track/path';
import { createUI } from '../ui';
import { t } from '../i18n';
import type { TownHistory } from '../world/history';
import {
  canRotateScenery,
  measureRoute,
  poseOnRoute,
  replaceRoute,
  routesOf,
  sameSelection,
  sceneryPose,
  type Layout,
  type Prop,
  type Route,
  type SceneryKind,
  type Selection,
} from '../world/layout';
import {
  addBridgeRamps,
  capKinds,
  canPlaceScenery,
  canRotateTrack,
  capPlacement,
  featurePlacement,
  freePlacement,
  isLegacyScenery,
  matchingCaps,
  placeTrack,
  rotateLooseTrack,
  rotateScenery,
  trackFeaturePose,
  type Cap,
} from '../world/placement';
import {
  advanceCrossing,
  canStartBus,
  crossingClear,
  TRAILING_CAR_OFFSET,
  TRAIN_SPEED,
  type Crossing,
} from '../world/traffic';
import type { Recipe } from './catalog';
import { createView } from './view';
import type { CameraAngle } from './camera';

type FloorPoint = Pick<Pose, 'x' | 'z'>;
type PlacementTool =
  | { type: 'scenery'; kind: SceneryKind; point: FloorPoint; heading: number }
  | { type: 'feature'; kind: TrackFeature; point: FloorPoint }
  | { type: 'track'; kind: TrackKind; point: FloorPoint; heading: number };

// A joined or lifted section can change where distance zero falls on the train's line.
function travelOffset(before: Route, after: Route) {
  function offsetAt(route: Route, pose: Pose) {
    return route.spans.find(
      ({ start }) =>
        Math.hypot(start.x - pose.x, start.z - pose.z) < 0.01 &&
        Math.cos(start.heading - pose.heading) > 0.99999,
    )?.offset;
  }
  return offsetAt(after, before.start) ?? -(offsetAt(before, after.start) ?? 0);
}

function crossingKey({ start }: Route['spans'][number]) {
  return [start.x, start.z, Math.cos(start.heading), Math.sin(start.heading)]
    .map((value) => Math.round(value * 1000))
    .join(',');
}

export function startPlayroom(host: HTMLElement, history: TownHistory, returnToMenu: () => void) {
  let following = false;
  let angle: CameraAngle = 'tabletop';
  const snowy = history.layout.theme === 'christmas';
  host.classList.toggle('christmas', snowy);
  const view = createView(host, {
    snowy,
    onFollowStop() {
      following = false;
      ui.setState({ following });
    },
    onAngleChange(next) {
      angle = next;
      ui.setState({ above: angle === 'above', trainView: angle === 'train' });
    },
  });
  const events = new AbortController();
  const options = { signal: events.signal };
  let routes = routesOf(history.layout);
  let newScenery = history.layout.scenery.filter((item) => !isLegacyScenery(item));
  let selection: Selection | null = null;
  let placing: PlacementTool | null = null;
  let hover: { x: number; y: number } | null = null;
  let playing = false;
  let travel = Math.max(65, routes[0].length - 65);
  let exporting = false;
  let disposed = false;
  let loopWorker: Worker | null = null;
  let previewEdit: TrackEdit | undefined;
  let proposedLoop: Layout | null = null;
  const crossings = new Map<Route['spans'][number], Crossing>();

  function segmentsOf(route: number) {
    return route === 0 ? history.layout.segments : history.layout.tracks![route - 1].segments;
  }

  function selectedCrossing() {
    if (selection?.type === 'track' || selection?.type === 'bus')
      return crossings.get(routes[selection.route].spans[selection.index]);
  }

  function refreshTraffic() {
    const crossing = selectedCrossing();
    ui.setState({
      crossing: !crossing
        ? undefined
        : crossing.waiting
          ? 'waiting'
          : crossing.elapsed !== undefined
            ? 'moving'
            : 'ready',
    });
  }

  function letBusCross() {
    const crossing = selectedCrossing();
    if (!crossing || crossing.waiting || crossing.elapsed !== undefined) return;
    crossing.waiting = true;
    refreshTraffic();
  }

  function select(next: Selection | null) {
    cancelHeightPreview();
    selection = next;
    view.select(next);
    refreshTraffic();
    if (!next) return ui.setState({ selected: null });
    if (next.type === 'track') {
      const pieces = routes[next.route].spans;
      const { kind, variant, feature } = pieces[next.index];
      ui.setState({
        selected: {
          type: 'track',
          id: `track-${next.route}-${next.index}`,
          piece: feature ?? kind,
          variant,
          feature,
          heightAction: heightAction(routes[next.route], next.index),
          swaps: swapChoices(history.layout, routes, next.route, next.index),
          addRamps: isDeck(kind) && pieces.length === 1,
          moveTrain: next.route > 0,
          canRotate: canRotateTrack(routes[next.route]),
          removeBlocked: trackRemovalBlock(routes, next.route, next.index),
        },
      });
    } else if (next.type === 'scenery') {
      const { kind } = history.layout.scenery[next.index];
      ui.setState({
        selected: {
          type: 'scenery',
          id: `scenery-${next.index}`,
          piece: kind,
          canRotate: canRotateScenery(kind),
        },
      });
    } else if (next.type === 'bus') {
      ui.setState({
        selected: {
          type: 'bus',
          id: `bus-${next.route}-${next.index}`,
          piece: 'bus',
          removeBlocked: 'removeBusWithCrossing',
        },
      });
    } else {
      ui.setState({
        selected: {
          type: 'train',
          id: next.type,
          piece: next.type === 'engine' ? (history.layout.engine ?? 'engine') : next.type,
          cargo: next.type === 'wagon',
          removeBlocked: 'keepTrain',
        },
      });
    }
  }

  function rebuild(trainDistance?: number) {
    const previous = routes[0];
    routes = routesOf(history.layout);
    newScenery = history.layout.scenery.filter((item) => !isLegacyScenery(item));
    const route = routes[0];
    const previousCrossings = new Map(
      [...crossings].map(([span, state]) => [crossingKey(span), state]),
    );
    crossings.clear();
    const shiftedTravel = travel + travelOffset(previous, route);
    // Opening a loop can move distance zero past the train on the old route.
    // Wrap on the old circumference before clamping to the surviving track.
    const adjustedTravel =
      previous.closed && !route.closed
        ? ((shiftedTravel % previous.length) + previous.length) % previous.length
        : shiftedTravel;
    travel = Math.max(
      0,
      Math.min(trainDistance ?? adjustedTravel, route.closed ? route.length : route.length - 22),
    );
    view.rebuild(history.layout, routes);
    for (const line of routes) {
      for (const span of line.spans) {
        if (span.feature !== 'crossing') continue;
        const crossing = previousCrossings.get(crossingKey(span)) ?? { side: 1, waiting: false };
        if (
          crossing.elapsed !== undefined &&
          history.layout.engine !== 'santa-sleigh' &&
          line === route &&
          !crossingClear(route, travel, (span.offset + span.end) / 2)
        ) {
          delete crossing.elapsed;
          crossing.waiting = true;
        }
        crossings.set(span, crossing);
        view.updateCrossing(span, crossing);
      }
    }
    view.train(route, travel);
    ui.setState({
      canUndo: history.canUndo,
      canCloseLoop: routes.some((line) => !line.closed),
      wagon: history.layout.freight?.car === 'wagon',
      loaded: history.layout.freight?.milk === 'wagon',
      santaSleigh: history.layout.engine === 'santa-sleigh',
    });
    if (
      history.layout.engine === 'santa-sleigh' &&
      (selection?.type === 'coach' || selection?.type === 'wagon')
    )
      selection = null;
    select(selection);
  }

  function commit(layout: Layout, trainDistance?: number) {
    cancelHeightPreview();
    cancelLoop();
    const saved = history.edit(layout);
    rebuild(trainDistance);
    if (!saved) ui.status('sessionOnly');
  }

  function cancelHeightPreview() {
    if (!previewEdit) return;
    previewEdit = undefined;
    view.clearEditPreview();
  }

  function buildHeightPreview() {
    if (previewEdit) commit(applyTrackEdit(history.layout, previewEdit));
  }

  function cancelLoop() {
    if (!loopWorker && !proposedLoop) return;
    loopWorker?.terminate();
    loopWorker = null;
    proposedLoop = null;
    view.clearLoopPreview();
    ui.setLoop('idle');
  }

  function findLoop(cap?: Cap) {
    const preferred = cap?.route ?? (selection?.type === 'track' ? selection.route : 0);
    const routeIndex = routes[preferred]?.closed
      ? routes.findIndex((line) => !line.closed)
      : preferred;
    const route = routes[routeIndex];
    if (!route) return;
    view.stopCameraMotion();
    cancelLoop();
    select(null);
    view.clearTrackPreview();
    ui.status();
    ui.setLoop('searching');
    const failed = () => {
      cancelLoop();
      ui.setLoop('idle');
      ui.status('loopUnavailable');
    };
    try {
      const worker = new Worker(new URL('../world/closure.worker.ts', import.meta.url), {
        type: 'module',
      });
      loopWorker = worker;
      worker.onmessage = ({ data: kinds }: MessageEvent<TrackKind[] | null>) => {
        if (worker !== loopWorker) return;
        cancelLoop();
        if (!kinds?.length) {
          ui.status('loopNotFound');
          return;
        }
        const segments = kinds.map((kind) => ({ kind, variant: ui.buildVariant }));
        proposedLoop = replaceRoute(history.layout, routeIndex, {
          start: route.start,
          segments: [...segmentsOf(routeIndex), ...segments],
        });
        view.showLoopPreview(measureRoute(segments, route.exit).spans);
        ui.setLoop('preview', segments.length);
      };
      worker.onerror = worker.onmessageerror = () => {
        if (worker === loopWorker) failed();
      };
      worker.postMessage({ layout: history.layout, routeIndex });
    } catch {
      failed();
    }
  }

  function trackObstacles(kind: TrackKind) {
    return isGroundTrack(kind) ? newScenery : history.layout.scenery;
  }

  function previewCap(kind: TrackKind, cap: Cap) {
    const candidate = capPlacement(routes, kind, cap, trackObstacles(kind));
    view.showTrackPreview(kind, candidate.start, candidate.valid, [], ui.buildVariant);
  }

  function toggleMilk() {
    if (history.layout.engine === 'santa-sleigh') return;
    const freight = history.layout.freight;
    if (freight?.car !== 'wagon') return;
    commit({
      ...history.layout,
      freight: { ...freight, milk: freight.milk === 'wagon' ? 'station' : 'wagon' },
    });
  }

  function toggleTrain() {
    const route = routes[0];
    if (!playing && !route.closed && travel >= route.length - 22) {
      if (busBlocksTrain(62)) return ui.status('waitForBus');
      travel = 62;
      view.train(route, travel);
    }
    playing = !playing;
    ui.setState({ playing });
  }

  function busBlocksTrain(next: number) {
    if (history.layout.engine === 'santa-sleigh' || !crossings.size) return false;
    const route = routes[0];
    return route.spans.some(
      (span) =>
        crossings.get(span)?.elapsed !== undefined &&
        !crossingClear(route, next, (span.offset + span.end) / 2),
    );
  }

  function tickCrossings(elapsed: number) {
    let changed = false;
    for (const [span, crossing] of crossings) {
      if (
        crossing.waiting &&
        (!routes[0].spans.includes(span) ||
          history.layout.engine === 'santa-sleigh' ||
          canStartBus(routes[0], travel, (span.offset + span.end) / 2, playing))
      ) {
        crossing.waiting = false;
        crossing.elapsed = 0;
        changed = true;
      }
      if (crossing.elapsed === undefined) continue;
      advanceCrossing(crossing, elapsed);
      view.updateCrossing(span, crossing);
      if (crossing.elapsed === undefined) changed = true;
    }
    if (changed) refreshTraffic();
  }

  function workPoint(cap?: Cap): FloorPoint | undefined {
    if (placing) return placing.point;
    if (cap) return routes[cap.route][cap.end];
    if (selection?.type === 'scenery') return history.layout.scenery[selection.index];
    if (selection?.type === 'track' || selection?.type === 'bus') {
      const route = routes[selection.route];
      return trackFeaturePose(route.spans[selection.index]);
    }
    if (selection)
      return poseOnRoute(
        routes[0],
        selection.type === 'engine' ? travel : travel - TRAILING_CAR_OFFSET,
      );
  }

  function selectedRecipe(): Recipe | undefined {
    if (!selection) return;
    if (selection.type === 'track') {
      const span = routes[selection.route].spans[selection.index];
      return span.feature === 'tunnel' ? 'tunnel' : span;
    }
    if (selection.type === 'scenery') return history.layout.scenery[selection.index].kind;
    if (selection.type === 'engine') return history.layout.engine ?? 'engine';
    if (selection.type === 'wagon' && history.layout.freight?.milk === 'wagon')
      return 'loaded-wagon';
    return selection.type;
  }

  async function download() {
    const recipe = selectedRecipe();
    if (!recipe || exporting) return;
    exporting = true;
    try {
      ui.status('preparingPrint');
      const { makeSTL } = await import('../print');
      const blob = await makeSTL(view.catalog.model(recipe));
      if (disposed) return;
      const link = document.createElement('a');
      const name =
        typeof recipe === 'string'
          ? recipe
          : recipe.variant + '-' + (recipe.feature ?? recipe.kind);
      link.download = 'railwaytown-' + name + '-mm.stl';
      link.href = URL.createObjectURL(blob);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      ui.status('printReady');
    } catch (error) {
      console.error('Could not export selected piece', error);
      ui.status('printFailed');
    } finally {
      exporting = false;
    }
  }

  function updateTrackGhost(tool: Extract<PlacementTool, { type: 'track' }>) {
    const candidate = freePlacement(
      routes,
      tool.kind,
      tool.point,
      tool.heading,
      trackObstacles(tool.kind),
    );
    const joins =
      candidate.valid && candidate.cap ? matchingCaps(routes, tool.kind, candidate.start) : [];
    view.showTrackPreview(tool.kind, candidate.start, candidate.valid, joins, ui.buildVariant);
    ui.setPlacement('track', candidate.valid, { joins, canRotate: true });
    return { candidate, joins };
  }

  function updateFeatureGhost(tool: Extract<PlacementTool, { type: 'feature' }>) {
    const candidate = featurePlacement(routes, history.layout.scenery, tool.kind, tool.point);
    view.showFeaturePreview(tool.kind, tool.point, candidate?.span, !!candidate?.valid);
    ui.setPlacement(tool.kind, !!candidate?.valid);
    return candidate;
  }

  function updateSceneryGhost(tool: Extract<PlacementTool, { type: 'scenery' }>) {
    const prop: Prop = { kind: tool.kind, ...tool.point };
    if (tool.heading) prop.heading = tool.heading;
    // Keep tree and station aiming consistent with the original screen-space targets.
    const { x, y } = view.floorScreenPoint(prop.x, prop.z);
    const valid =
      !(isLegacyScenery(prop) && view.hit(x, y)) &&
      canPlaceScenery(routes, history.layout.scenery, prop);
    view.positionSceneryPreview(sceneryPose(prop), valid);
    ui.setPlacement(tool.kind, valid, { canRotate: canRotateScenery(tool.kind) });
    return { prop, valid };
  }

  function aim(x: number, y: number) {
    if (!placing) return;
    const point = view.floorPoint(x, y);
    if (!point) return;
    placing.point = { x: point.x, z: point.z };
    if (placing.type === 'track') {
      updateTrackGhost(placing);
    } else if (placing.type === 'feature') {
      updateFeatureGhost(placing);
    } else {
      updateSceneryGhost(placing);
    }
  }

  function beginPlacement(tool: PlacementTool) {
    view.stopCameraMotion();
    if (angle === 'train') view.setAngle('tabletop', undefined, true);
    placing = tool;
    if (tool.type === 'scenery') view.showSceneryPreview(tool.kind);
    const bounds = view.canvas.getBoundingClientRect();
    aim(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    view.canvas.classList.add('placing');
    view.canvas.focus({ preventScroll: true });
    if (tool.type === 'scenery') {
      ui.status('aimScenery', tool.kind);
    } else {
      ui.status(
        tool.type === 'feature' ? 'aimFeature' : isDeck(tool.kind) ? 'aimBridge' : 'aimTrack',
      );
    }
  }

  function rotate() {
    if (placing) {
      if (placing.type === 'feature') return;
      if (placing.type === 'scenery' && !canRotateScenery(placing.kind)) return;
      placing.heading = turnHeading(placing.heading);
      if (placing.type === 'track') updateTrackGhost(placing);
      else updateSceneryGhost(placing);
      view.canvas.focus({ preventScroll: true });
      return;
    }

    const layout = history.layout;
    let turned: Layout;
    if (selection?.type === 'scenery' && canRotateScenery(layout.scenery[selection.index].kind)) {
      turned = rotateScenery(layout, routes, selection.index);
    } else if (selection?.type === 'track' && canRotateTrack(routes[selection.route])) {
      turned = rotateLooseTrack(layout, routes, selection.route);
    } else return;

    if (turned === layout) return ui.status('noTurnRoom');
    ui.status();
    commit(turned);
  }

  function confirmPlacement() {
    if (!placing) return;
    let layout: Layout;
    let nextCap: Cap | undefined;
    let placedSelection: Selection | undefined;
    if (placing.type === 'track') {
      const { candidate, joins } = updateTrackGhost(placing);
      if (!candidate.valid) return ui.status('invalidTrack');
      layout = placeTrack(history.layout, routes, placing.kind, candidate, ui.buildVariant);
      if (isDeck(placing.kind) && !candidate.cap)
        placedSelection = { type: 'track', route: routes.length, index: 0 };
      if (joins.length) view.flashTrackSnap(joins);
      if (joins.length < 2) nextCap = candidate.cap ?? { route: routes.length, end: 'exit' };
    } else if (placing.type === 'feature') {
      const target = updateFeatureGhost(placing);
      if (!target?.valid) return ui.status('invalidFeature');
      const feature = placing.kind;
      const segments = segmentsOf(target.route).map((segment, i) =>
        i === target.index ? { ...segment, feature } : segment,
      );
      layout = replaceRoute(history.layout, target.route, {
        start: routes[target.route].start,
        segments,
      });
      placedSelection = { type: 'track', route: target.route, index: target.index };
    } else {
      const { prop, valid } = updateSceneryGhost(placing);
      if (!valid) return ui.status('invalidScenery');
      layout = {
        ...history.layout,
        scenery: [...history.layout.scenery, prop],
      };
    }
    cancelPlacement();
    if (placedSelection) selection = placedSelection;
    commit(layout);
    if (nextCap) view.revealEnd(routes[nextCap.route], nextCap.end);
  }

  function cancelPlacement() {
    if (!placing) return;
    if (placing.type === 'track') view.clearTrackPreview();
    else view.clearSceneryPreview();
    placing = null;
    hover = null;
    ui.setPlacement(null);
    ui.status();
    view.canvas.classList.remove('placing');
  }

  function undo() {
    cancelHeightPreview();
    cancelLoop();
    ui.dismissCap();
    cancelPlacement();
    if (!history.canUndo) return;
    selection = null;
    const saved = history.undo();
    rebuild();
    if (!saved) ui.status('sessionOnly');
  }

  const ui = createUI(
    host,
    {
      loadImages: view.loadImages,
      returnToMenu,
      undo,
      showTown: () => view.showTown(),
      revealSelection(menu) {
        if (selection?.type === 'track' || selection?.type === 'scenery')
          view.revealSelection(selection, menu);
      },
      restoreSelectionView: view.restoreSelectionView,
      toggleAbove(cap) {
        const next = angle === 'above' ? 'tabletop' : 'above';
        if (following) view.stopCameraMotion();
        view.setAngle(next, workPoint(cap));
      },
      toggleTrainView() {
        if (angle === 'train') {
          view.stopCameraMotion();
          view.setAngle('tabletop');
        } else {
          following = true;
          view.setFollowing(true);
          view.setAngle('train');
          ui.setState({ following });
        }
      },
      zoomBy: view.zoomBy,
      rotateTable: (step, cap) => view.rotateTable(step, workPoint(cap)),
      toggleFollow() {
        following = !following;
        view.setFollowing(following);
        ui.setState({ following });
      },
      findLoop,
      cancelLoop,
      buildLoop() {
        if (proposedLoop) commit(proposedLoop);
      },
      chooseTrack(kind, cap) {
        if (!cap) {
          beginPlacement({ type: 'track', kind, heading: 0, point: { x: 0, z: 0 } });
          return;
        }
        const candidate = capPlacement(routes, kind, cap, trackObstacles(kind));
        if (!candidate.valid) {
          ui.status('spaceOccupied');
          return false;
        }
        selection = null;
        const beforeCount = routes.length;
        const next = placeTrack(history.layout, routes, kind, candidate, ui.buildVariant);
        view.clearTrackPreview();
        commit(next);
        // Follow an extension on the same line. A bridge may have merged two lines.
        if (routes.length === beforeCount) view.revealEnd(routes[cap.route], cap.end);
      },
      addFeature(kind) {
        beginPlacement({ type: 'feature', kind, point: { x: 0, z: 0 } });
      },
      removeFeature() {
        if (selection?.type !== 'track') return;
        const { route, index } = selection;
        const segments = segmentsOf(route).map((segment, i) =>
          i === index ? { kind: segment.kind, variant: segment.variant } : segment,
        );
        commit(replaceRoute(history.layout, route, { start: routes[route].start, segments }));
      },
      letBusCross,
      toggleSantaSleigh() {
        const layout = { ...history.layout };
        if (layout.engine === 'santa-sleigh') delete layout.engine;
        else layout.engine = 'santa-sleigh';
        commit(layout);
      },
      toggleWagon() {
        if (history.layout.engine === 'santa-sleigh') return;
        const previous = history.layout.freight;
        const car = previous?.car === 'wagon' ? 'coach' : 'wagon';
        commit({ ...history.layout, freight: { car, milk: previous?.milk ?? 'farm' } });
      },
      toggleMilk,
      confirmPlacement,
      rotate,
      cancelPlacement,
      toggleTrain,
      printPreview() {
        const recipe = selectedRecipe();
        return recipe && view.photo(recipe);
      },
      downloadSTL: download,
      previewHeight() {
        if (selection?.type !== 'track') return false;
        const { route, index } = selection;
        previewEdit = hillEdit(history.layout, routes, route, index);
        if (!previewEdit) {
          ui.status('noRampRoom');
          return false;
        }
        if (previewEdit.changes.length === 1) {
          buildHeightPreview();
          return false;
        }
        view.stopCameraMotion();
        view.showEditPreview(routes[route], previewEdit.changes);
        return true;
      },
      cancelHeightPreview,
      buildHeightPreview,
      swap(choice) {
        if (selection?.type !== 'track') return;
        const next = swapTrack(history.layout, routes, selection.route, selection.index, choice);
        if (next !== history.layout) commit(next);
      },
      addRamps() {
        if (selection?.type !== 'track') return;
        const next = addBridgeRamps(history.layout, selection.route, ui.buildVariant);
        if (next === history.layout) return ui.status('noRampsRoom');
        selection = null;
        commit(next);
        view.showTown();
      },
      moveTrain() {
        if (selection?.type !== 'track' || selection.route === 0) return;
        const layout = history.layout;
        const tracks = [...layout.tracks!];
        const selectionRoute = selection.route;
        const destination = tracks[selectionRoute - 1];
        tracks[selection.route - 1] = { start: routes[0].start, segments: layout.segments };
        const distance = routes[selection.route].spans[selection.index].offset + 62;
        selection = null;
        commit({ ...layout, ...destination, tracks }, distance);
      },
      removeSelection() {
        if (selection?.type === 'scenery') {
          const index = selection.index;
          selection = null;
          const layout = history.layout;
          commit({ ...layout, scenery: layout.scenery.filter((_, i) => i !== index) });
          return;
        }
        if (selection?.type !== 'track') return;
        const { route: routeIndex, index } = selection;
        const route = routes[routeIndex];
        const next = removeTrack(history.layout, routes, routeIndex, index);
        if (next === history.layout) return;
        selection = null;
        commit(next);
        if (route.spans.length > 1)
          view.revealEnd(routes[routeIndex], index === route.spans.length - 1 ? 'exit' : 'start');
      },
      capHeightAction({ route, end }) {
        const line = routes[route];
        return heightAction(line, end === 'start' ? 0 : line.spans.length - 1, end);
      },
      changeCapHeight({ route, end }) {
        const index = end === 'start' ? 0 : routes[route].spans.length - 1;
        const edit = hillEdit(history.layout, routes, route, index, end);
        if (!edit) return ui.status('noEndRampRoom');
        ui.dismissCap();
        selection = { type: 'track', route, index };
        commit(applyTrackEdit(history.layout, edit));
      },
      openCap(cap) {
        view.stopCameraMotion();
        cancelPlacement();
        select(null);
        const kinds = capKinds(routes[cap.route], cap.end);
        previewCap(kinds.includes('left') ? 'left' : kinds[0], cap);
      },
      closeCap: () => view.clearTrackPreview(),
      previewTrack: previewCap,
      clearSelection: () => select(null),
      selectTool: () => select(null),
      addScenery(kind) {
        beginPlacement({ type: 'scenery', kind, heading: 0, point: { x: 0, z: 0 } });
      },
      setVariant(variant) {
        if (selection?.type !== 'track') return;
        const { route, index } = selection;
        const pieces = segmentsOf(route);
        if (pieces[index].variant === variant) return;
        const segments = pieces.map((s, i) => (i === index ? { ...s, variant } : s));
        commit(replaceRoute(history.layout, route, { start: routes[route].start, segments }));
      },
    },
    view.images,
    snowy ? 'christmas' : 'classic',
  );
  rebuild();
  if (snowy) view.showTown(true);
  else if (history.persisted) view.showTown(true, true);

  function handleTap(x: number, y: number, pointerType: string) {
    if (previewEdit && view.hitEditPreview(x, y)) return buildHeightPreview();
    cancelLoop();
    if (placing) {
      hover = null;
      aim(x, y);
      if (pointerType !== 'touch') confirmPlacement();
    } else {
      ui.dismissCap();
      const hit = view.hit(x, y);
      ui.dismissSelectionMenu();
      if (hit?.milk && history.layout.freight?.car === 'wagon') {
        selection = { type: 'wagon' };
        toggleMilk();
      } else {
        select(hit?.selection ?? null);
        if (hit?.crossingGate) letBusCross();
      }
    }
  }

  let press: { x: number; y: number; id: number } | null = null;
  const activePointers = new Set<number>();
  const canvas = view.canvas;
  canvas.setAttribute('aria-label', t('canvasLabel'));
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      press =
        !activePointers.size && e.isPrimary && e.button === 0
          ? { x: e.clientX, y: e.clientY, id: e.pointerId }
          : null;
      activePointers.add(e.pointerId);
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (placing && e.pointerType !== 'touch' && e.buttons === 0)
        hover = { x: e.clientX, y: e.clientY };
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) press = null;
    },
    options,
  );
  canvas.addEventListener(
    'pointercancel',
    (e) => {
      activePointers.delete(e.pointerId);
      press = null;
    },
    options,
  );
  canvas.addEventListener(
    'pointerup',
    (e) => {
      const tap = activePointers.size === 1 && press?.id === e.pointerId;
      activePointers.delete(e.pointerId);
      press = null;
      if (tap) handleTap(e.clientX, e.clientY, e.pointerType);
    },
    options,
  );
  canvas.addEventListener(
    'wheel',
    () => {
      press = null;
    },
    options,
  );
  canvas.addEventListener(
    'lostpointercapture',
    (e) => {
      activePointers.delete(e.pointerId);
      if (press?.id === e.pointerId) press = null;
    },
    options,
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (host.hidden) return;
      if (e.key === 'Escape') {
        cancelPlacement();
        select(null);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      }
    },
    options,
  );
  canvas.addEventListener(
    'keydown',
    (e) => {
      if (e.key === ' ') {
        e.preventDefault();
        toggleTrain();
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && ['+', '=', '-'].includes(e.key)) {
        e.preventDefault();
        view.zoomBy(e.key === '-' ? 1 / 1.28 : 1.28);
      }
      if (e.key === 'Enter' && placing) confirmPlacement();
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey) rotate();
      if (!placing && (e.key === '[' || e.key === ']')) {
        cancelLoop();
        ui.dismissCap();
        ui.dismissSelectionMenu();
        const items: Selection[] = [
          ...routes.flatMap((line, route) =>
            line.spans.flatMap((span, index): Selection[] => [
              { type: 'track', route, index },
              ...(span.feature === 'crossing' ? [{ type: 'bus' as const, route, index }] : []),
            ]),
          ),
          ...history.layout.scenery.map((_, index) => ({ type: 'scenery' as const, index })),
          { type: 'engine' },
          ...(history.layout.engine === 'santa-sleigh'
            ? []
            : [
                {
                  type:
                    history.layout.freight?.car === 'wagon'
                      ? ('wagon' as const)
                      : ('coach' as const),
                },
              ]),
        ];
        const index = items.findIndex((s) => sameSelection(s, selection));
        select(items[(index + (e.key === ']' ? 1 : -1) + items.length) % items.length]);
      }
    },
    options,
  );

  // Arrow keys aim the ghost while placing. Otherwise MapControls pans the floor.
  canvas.addEventListener(
    'keydown',
    (event) => {
      if (!placing || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key))
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const point = view.floorScreenPoint(placing.point.x, placing.point.z);
      const step = event.shiftKey ? 40 : 10;
      if (event.key === 'ArrowLeft') point.x -= step;
      if (event.key === 'ArrowRight') point.x += step;
      if (event.key === 'ArrowUp') point.y -= step;
      if (event.key === 'ArrowDown') point.y += step;
      aim(point.x, point.y);
    },
    { ...options, capture: true },
  );

  let frame = 0;
  let last = 0;
  function tick(now: number) {
    const elapsed = Math.min((now - (last || now)) / 1000, 0.075);
    last = now;
    if (playing) {
      const route = routes[0];
      const next = travel + elapsed * TRAIN_SPEED;
      const updated = route.closed ? next % route.length : Math.min(next, route.length - 22);
      if (updated !== travel && !busBlocksTrain(updated)) {
        travel = updated;
        view.train(route, travel);
      }
    }
    tickCrossings(elapsed);
    view.updateCamera(elapsed);
    if (hover) {
      aim(hover.x, hover.y);
      hover = null;
    }
    const plus = view.render();
    if (plus) ui.setCaps(plus);
    frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return {
    localize() {
      canvas.setAttribute('aria-label', t('canvasLabel'));
      ui.localize();
    },
    pause() {
      cancelAnimationFrame(frame);
    },
    resume() {
      last = 0;
      frame = requestAnimationFrame(tick);
    },
    dispose() {
      disposed = true;
      cancelLoop();
      cancelAnimationFrame(frame);
      events.abort();
      ui.dispose();
      view.dispose();
    },
  };
}
