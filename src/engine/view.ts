import type { Segment } from '../track/path';
import {
  ACESFilmicToneMapping,
  Box2,
  Box3,
  BoxGeometry,
  Matrix4,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PCFShadowMap,
  Plane,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { buildFloor } from '../art';
import { roadHeight } from '../art/railway';
import type { Pose, TrackKind } from '../track';
import {
  isGroundTrack,
  trackLength,
  transformPose,
  type TrackFeature,
  type Variant,
} from '../track/path';
import {
  type Layout,
  type Route,
  type SceneryKind,
  type Selection,
  poseOnRoute,
  sameSelection,
  sceneryPose,
} from '../world/layout';
import { capHeight, capKinds, trackFeaturePose, type Cap, type TrackEnd } from '../world/placement';
import { crossingMotion, type Crossing } from '../world/traffic';
import { carPoseOnRoute } from '../world/train-motion';
import {
  activeWagons,
  trainOf,
  wagonLoaded,
  wagonOffset,
  ENGINE_HALF_WHEELBASE,
  WAGON_HALF_WHEELBASE,
  type Wagon,
} from '../world/train';
import { CONNECTOR_CENTER, TRACK_HEIGHT } from '../track/mesh';
import { createCatalog, recipeKey, type Recipe } from './catalog';
import { createCameraMotion, type CameraAngle } from './camera';
import { renderThumbnails, trayRecipes } from './thumbnails';
import { capFan, createSnapFeedback } from './connectors';
import { buildDemoSnow } from './snow';
import { animateSantaFlight, optimizeSantaFlight } from './santa-flight';

function place(object: Object3D, pose: Pose, height = 0) {
  object.position.set(pose.x, height, pose.z);
  object.rotation.y = -pose.heading;
}

const trackEnds = ['start', 'exit'] as const;
type ProjectedCap = { cap: Cap; position: Vector3; route: Route };

function capPosition(route: Route, end: TrackEnd) {
  const pose = route[end];
  return new Vector3(
    pose.x + CONNECTOR_CENTER * Math.cos(pose.heading),
    TRACK_HEIGHT + capHeight(route, end),
    pose.z + CONNECTOR_CENTER * Math.sin(pose.heading),
  );
}

function placeCar(car: Object3D, route: Route, travel: number, halfWheelbase: number) {
  const pose = carPoseOnRoute(route, travel, halfWheelbase);
  place(car, pose, 6.8 + pose.elevation);
  car.rotation.order = 'YXZ';
  car.rotation.z = pose.pitch;
}

export function createView(
  host: HTMLElement,
  {
    demo = false,
    snowy = false,
    onFollowStop,
    onAngleChange,
  }: {
    demo?: boolean;
    snowy?: boolean;
    onFollowStop?: () => void;
    onAngleChange?: (angle: CameraAngle) => void;
  } = {},
) {
  const renderer = new WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
  });
  const canvas = renderer.domElement;
  if (demo) {
    canvas.id = 'town-demo';
    canvas.setAttribute('aria-hidden', 'true');
  } else {
    canvas.id = 'railway-canvas';
    canvas.tabIndex = 0;
  }
  host.append(canvas);
  const catalog = createCatalog();
  const images: Record<string, string> = {};
  const recipes = trayRecipes();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, demo ? 1.5 : 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const scene = new Scene();
  scene.background = new Color(snowy ? 0xeaf2f8 : 0xf4ddbd);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 5000);
  camera.position.set(44, 335, 580);
  const controls = new MapControls(camera, canvas);
  controls.target.set(0, 9, -9);
  controls.enableRotate = false;
  controls.zoomToCursor = true;
  controls.screenSpacePanning = false;
  controls.minZoom = 0.32;
  controls.maxZoom = 4;
  controls.enabled = !demo;
  if (!demo) controls.listenToKeyEvents(canvas);
  controls.update();
  const cameraMotion = createCameraMotion(camera, controls, canvas, onFollowStop, onAngleChange);

  const sun = new DirectionalLight(snowy ? 0xfff7eb : 0xfff0d7, 3.25);
  sun.position.set(-260, 440, 130);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -320,
    right: 320,
    top: 320,
    bottom: -320,
    near: 8,
    far: 1000,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.15;
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.00015;
  scene.add(
    sun,
    sun.target,
    new HemisphereLight(snowy ? 0xeaf4ff : 0xfff8ee, snowy ? 0xc7d6e2 : 0xe9c9ae, 1.3),
  );
  const floor = buildFloor(catalog.palette, snowy);
  floor.surface.geometry.computeBoundingBox();
  const floorHalfWidth = floor.surface.geometry.boundingBox!.max.x;
  const floorMap = floor.map;
  const floorRepeat = floorMap?.repeat.clone();
  scene.add(floor.group);

  const world = new Group();
  let townSnow: ReturnType<typeof buildDemoSnow> | undefined;
  const loopGhost = new Group();
  const engine = new Group();
  let engineKind = 'engine';
  let disposeSantaFlight: (() => void) | undefined;
  const flightObstacles: Box3[] = [];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  engine.add(catalog.instance('engine'));
  const townMilk = catalog.instance('milk');
  const cars: Group[] = [engine];
  const wagons = new Map<string, Group>();
  let active: Wagon[] = [];
  engine.userData.selection = { type: 'engine' };
  townMilk.userData.milk = true;
  scene.add(world, loopGhost, townMilk, engine);
  const steam = new Group();
  const puffGeometry = new SphereGeometry(1, 10, 8);
  for (let i = 0; i < 5; i++) {
    const material = new MeshBasicMaterial({
      color: 0xfff8e9,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    steam.add(new Mesh(puffGeometry, material));
  }
  steam.visible = false;
  scene.add(steam);
  const connections = new Group();
  const drawbarGeometry = new BoxGeometry(1, 2.3, 2.3);
  scene.add(connections);
  let wheelTravel = 0;
  function rotateWheels(car: Group, distance: number) {
    const angle = reducedMotion.matches ? 0 : -distance / 9;
    car.traverse((node) => {
      if (node.name === 'rolling wheel') node.rotation.z = angle;
      if (node.name === 'drive rod') {
        node.position.x = -0.45 + Math.cos(angle) * 4.2;
        node.position.y = 9 + Math.sin(angle) * 4.2;
      }
    });
  }
  const trackParts = new Map<Route['spans'][number], Group>();
  const crossingParts = new Map<
    Route['spans'][number],
    {
      near: Object3D;
      far: Object3D;
      bus: Group;
      tilt: Group;
    }
  >();
  // Give the narrow arm a larger picking target on the scene instance.
  const gateTarget = new BoxGeometry(29, 11, 12);
  const gateTargetMaterial = new MeshBasicMaterial({ visible: false });
  const ghostMaterial = new MeshStandardMaterial({
    color: 0xb9e8bd,
    transparent: true,
    opacity: 0.61,
    depthWrite: false,
  });
  const blockedMaterial = ghostMaterial.clone();
  blockedMaterial.color.setHex(0xf29788);
  const trackGhosts = new Map<string, Group>();
  let trackGhost: Group | undefined;
  let trackValid: boolean | undefined;
  let sceneryGhost: Group | null = null;
  let previewTrackPart: Group | undefined;
  let previewRecipe: Recipe | undefined;
  let sceneryValid = true;
  const previewFinishes = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const sceneryFinishes = new Map<Mesh, Mesh['material']>();
  const caps: ProjectedCap[] = [];
  const highlight = new Map<Mesh, Mesh['material']>();
  const tinted = new Map<MeshStandardMaterial, MeshStandardMaterial>();
  const ray = new Raycaster();
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  let frameWidth = 0;
  let frameHeight = 0;
  let dirty = true;
  const snapFeedback = createSnapFeedback(() => {
    dirty = true;
  });
  scene.add(snapFeedback.group);
  let cameraMoved = true;
  let capsChanged = true;
  controls.addEventListener('change', () => {
    dirty = true;
    cameraMoved = true;
  });

  let portrait = false;
  let oriented = false;
  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    frameWidth = host.clientWidth;
    frameHeight = host.clientHeight;
    const aspect = Math.max(1, frameWidth) / Math.max(1, frameHeight);
    const nextPortrait = aspect < 0.78;
    if (!oriented && frameWidth && frameHeight) {
      oriented = true;
      const offset = demo
        ? new Vector3(265, 400, 570)
        : nextPortrait
          ? new Vector3(530, 520, 175)
          : new Vector3(44, 335, 580);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    }
    portrait = nextPortrait;
    const height = demo
      ? Math.max(230, 465 / aspect)
      : portrait
        ? 380 / aspect
        : Math.max(246, 447 / aspect);
    camera.left = (-height * aspect) / 2;
    camera.right = -camera.left;
    camera.top = height / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    renderer.setSize(frameWidth, frameHeight, false);
    frameLoopPreview();
    dirty = cameraMoved = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  function previewFinish(material: MeshStandardMaterial) {
    let finish = previewFinishes.get(material);
    if (!finish) {
      finish = material.clone();
      finish.color.lerp(ghostMaterial.color, 0.32);
      finish.transparent = true;
      finish.opacity = 0.54;
      finish.depthWrite = false;
      previewFinishes.set(material, finish);
    }
    return finish;
  }

  function ghostOf(recipe: Recipe, material?: MeshStandardMaterial, parent: Object3D = scene) {
    const object = catalog.instance(recipe);
    object.traverse((node) => {
      if (node instanceof Mesh) {
        if (material) node.material = material;
        else {
          node.material = Array.isArray(node.material)
            ? node.material.map(previewFinish)
            : previewFinish(node.material);
          sceneryFinishes.set(node, node.material);
        }
        node.castShadow = node.receiveShadow = false;
      }
    });
    parent.add(object);
    dirty = true;
    return object;
  }

  function clearTrackPreview() {
    snapFeedback.preview([], TRACK_HEIGHT + 0.24);
    if (!trackGhost) return;
    trackGhost.visible = false;
    trackGhost = undefined;
    trackValid = undefined;
    dirty = true;
  }

  function snapPoses(joins: readonly Cap[]) {
    return caps
      .filter(({ cap }) => joins.some((join) => cap.route === join.route && cap.end === join.end))
      .map(({ cap, route }) => ({ ...route[cap.end], elevation: capHeight(route, cap.end) }));
  }

  function showTrackPreview(
    kind: TrackKind,
    start: Pose,
    valid: boolean,
    joins: readonly Cap[] = [],
    variant: Variant = 'classic',
  ) {
    const key = `${kind}/${variant}`;
    let candidate = trackGhosts.get(key);
    if (!candidate) {
      candidate = ghostOf({ kind, variant }, ghostMaterial);
      trackGhosts.set(key, candidate);
    }
    if (trackGhost !== candidate) {
      clearTrackPreview();
      trackGhost = candidate;
      trackValid = undefined;
    }
    if (trackValid !== valid) {
      candidate.traverse((node) => {
        if (node instanceof Mesh) node.material = valid ? ghostMaterial : blockedMaterial;
      });
      trackValid = valid;
    }
    place(candidate, start);
    candidate.visible = true;
    snapFeedback.preview(valid ? snapPoses(joins) : [], TRACK_HEIGHT + 0.24);
    dirty = true;
  }

  function frameLoopPreview() {
    if (!loopGhost.children.length || !frameWidth || !frameHeight) return;
    camera.updateMatrixWorld();
    loopGhost.updateMatrixWorld(true);
    // Measure the projected track, since broad world bounds overestimate bends.
    const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const transform = new Matrix4();
    const point = new Vector3();
    const projected = new Vector2();
    const bounds = new Box2();
    loopGhost.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      transform.multiplyMatrices(clip, node.matrixWorld);
      const positions = node.geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i).applyMatrix4(transform);
        bounds.expandByPoint(projected.set(point.x, point.y));
      }
    });
    if (bounds.isEmpty()) return;

    const { left, right, bottom, top } = cameraMotion.safeFrame();
    const size = bounds.getSize(new Vector2());
    const limit = Math.min((right - left) / size.x, (top - bottom) / size.y, 1);
    const zoom = Math.max(controls.minZoom, camera.zoom * limit);
    const scale = zoom / camera.zoom;
    const offset = (min: number, max: number, low: number, high: number) => {
      // Keep zero pan if it lies in the range of offsets that fit both edges.
      const first = max * scale - high;
      const last = min * scale - low;
      return first <= last ? Math.max(first, Math.min(0, last)) : (first + last) / 2;
    };
    const x = offset(bounds.min.x, bounds.max.x, left, right);
    const y = offset(bounds.min.y, bounds.max.y, bottom, top);
    if (zoom === camera.zoom && !x && !y) return;

    cameraMotion.frameOffset(x, y, zoom);
  }

  function showLoopPreview(pieces: { kind: TrackKind; variant: Variant; start: Pose }[]) {
    clearTrackPreview();
    loopGhost.clear();
    for (const piece of pieces) {
      const ghost = ghostOf({ kind: piece.kind, variant: piece.variant }, ghostMaterial, loopGhost);
      place(ghost, piece.start);
    }
    frameLoopPreview();
    dirty = true;
  }

  const hiddenForEdit: Group[] = [];
  function showEditPreview(route: Route, changes: { index: number; piece: Segment }[]) {
    for (const { index } of changes) {
      const part = trackParts.get(route.spans[index])!;
      hiddenForEdit.push(part);
      part.visible = false;
    }
    showLoopPreview(
      changes.map(({ index, piece }) => ({ ...piece, start: route.spans[index].start })),
    );
  }

  function clearEditPreview() {
    for (const part of hiddenForEdit) part.visible = true;
    hiddenForEdit.length = 0;
    clearLoopPreview();
  }

  function clearLoopPreview() {
    if (!loopGhost.children.length) return;
    loopGhost.clear();
    dirty = true;
  }

  function useRay(x: number, y: number) {
    const bounds = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new Vector2(
        (2 * (x - bounds.left)) / bounds.width - 1,
        1 - (2 * (y - bounds.top)) / bounds.height,
      ),
      camera,
    );
  }

  function highlightMaterial(material: MeshStandardMaterial) {
    let result = tinted.get(material);
    if (!result) {
      result = material.clone();
      result.emissive.setHex(0xfbaf4e);
      result.emissiveIntensity = 0.38;
      tinted.set(material, result);
    }
    return result;
  }

  function showToyPreview(recipe: Recipe) {
    if (previewRecipe && recipeKey(previewRecipe) === recipeKey(recipe)) return;
    sceneryGhost?.removeFromParent();
    sceneryFinishes.clear();
    sceneryValid = true;
    sceneryGhost = ghostOf(recipe);
    previewRecipe = recipe;
    capsChanged = true;
    clearTrackPreview();
  }

  function positionToyPreview(pose: Pose, valid: boolean) {
    if (!sceneryGhost) return;
    place(sceneryGhost, pose);
    if (valid !== sceneryValid) {
      for (const [mesh, finish] of sceneryFinishes)
        mesh.material = valid ? finish : blockedMaterial;
      sceneryValid = valid;
    }
    dirty = true;
  }

  function updateCrossing(span: Route['spans'][number], traffic: Crossing) {
    const parts = crossingParts.get(span);
    if (!parts) return;
    const { gate, offset, direction } = crossingMotion(traffic);
    parts.near.rotation.z = (-gate * Math.PI) / 2;
    parts.far.rotation.z = (gate * Math.PI) / 2;
    const front = roadHeight(offset + 8);
    const rear = roadHeight(offset - 8);
    parts.tilt.rotation.x = -Math.atan2(front - rear, 16);
    parts.tilt.position.set(0, (front + rear) / 2, offset);
    parts.bus.rotation.y = (-direction * Math.PI) / 2;
    dirty = true;
  }

  function projectCap({ cap, position, route }: ProjectedCap) {
    const p = position.clone().project(camera);
    const visible = !sceneryGhost && Math.abs(p.x) < 1 && Math.abs(p.y) < 1;
    return {
      cap,
      x: ((1 + p.x) * frameWidth) / 2,
      y: ((1 - p.y) * frameHeight) / 2,
      visible,
      kinds: capKinds(route, cap.end),
      getFan: () =>
        visible ? capFan(route, cap.end, position, camera, frameWidth, frameHeight) : [],
    };
  }

  function selectionObject(selection: Selection | null) {
    return [...world.children, ...cars].find((object) =>
      sameSelection(object.userData.selection, selection),
    );
  }

  function revealAboveMenu(objects: readonly Object3D[], menu: DOMRectReadOnly) {
    const frame = canvas.getBoundingClientRect();
    if (!frame.height || !frame.width) return;
    camera.updateMatrixWorld();
    const projected = new Box2();
    for (const object of objects) {
      if (!object.visible) continue;
      const bounds = new Box3().setFromObject(object);
      if (bounds.isEmpty()) continue;
      for (const x of [bounds.min.x, bounds.max.x])
        for (const y of [bounds.min.y, bounds.max.y])
          for (const z of [bounds.min.z, bounds.max.z])
            projected.expandByPoint(new Vector3(x, y, z).project(camera));
    }
    if (projected.isEmpty()) return;
    const left = ((menu.left - frame.left - 10) / frame.width) * 2 - 1;
    const right = ((menu.right - frame.left + 10) / frame.width) * 2 - 1;
    const bottom = 1 - ((menu.top - frame.top - 14) / frame.height) * 2;
    if (projected.max.x < left || projected.min.x > right || projected.min.y >= bottom) return;
    const top = 1 - (72 / frame.height) * 2;
    const lift = Math.min(bottom - projected.min.y, top - projected.max.y);
    if (lift > 0) cameraMotion.revealAbove(lift);
  }

  return {
    canvas,
    catalog,
    images,
    loadImages(keys: readonly string[]) {
      const missing: Record<string, Recipe> = {};
      for (const key of keys) {
        if (!images[key]) missing[key] = recipes[key];
      }
      if (!Object.keys(missing).length) return;
      Object.assign(images, renderThumbnails(renderer, catalog, missing));
      dirty = true;
    },
    photo(recipe: Recipe) {
      const key = recipeKey(recipe);
      if (!images[key]) {
        Object.assign(images, renderThumbnails(renderer, catalog, { [key]: recipe }));
        dirty = true;
      }
      return images[key];
    },
    showTown(immediately = false, onlyIfNeeded = false) {
      cameraMotion.showTown([world, ...cars], immediately, onlyIfNeeded);
    },
    setAngle: cameraMotion.setAngle,
    rotateTable: cameraMotion.rotateTable,
    zoomBy: cameraMotion.zoomBy,
    setFollowing: cameraMotion.setFollowing,
    stopCameraMotion: cameraMotion.stopCameraMotion,
    updateCamera: cameraMotion.updateCamera,
    rebuild(layout: Layout, routes: Route[]) {
      world.clear();
      flightObstacles.length = 0;
      trackParts.clear();
      crossingParts.clear();
      const newEngine = layout.engine ?? 'engine';
      if (newEngine !== engineKind) {
        engineKind = newEngine;
        disposeSantaFlight?.();
        disposeSantaFlight = undefined;
        engine.clear();
        const instance = catalog.instance(newEngine);
        if (newEngine === 'santa-sleigh') disposeSantaFlight = optimizeSantaFlight(instance);
        engine.add(instance);
      }
      const train = trainOf(layout);
      active = activeWagons(layout, routes[0]);
      for (const car of cars.slice(1)) car.removeFromParent();
      cars.splice(1);
      wagons.clear();
      connections.clear();
      for (const wagon of active) {
        const loaded = wagonLoaded(train, wagon);
        const group = catalog.instance({ wagon: wagon.kind, color: wagon.color, loaded });
        group.userData.selection = { type: 'car', id: wagon.id };
        if (wagon.kind === 'wagon' && loaded) {
          const milk = group.getObjectByName('Milk churn');
          if (milk) milk.userData.milk = true;
        }
        wagons.set(wagon.id, group);
        cars.push(group);
        scene.add(group);
        const drawbar = new Mesh(drawbarGeometry, catalog.palette.darkWood);
        drawbar.castShadow = true;
        connections.add(drawbar);
      }
      const pickup = layout.scenery.find(({ kind }) =>
        train.milk.location === 'station'
          ? kind === 'station' || kind === 'christmas-station'
          : kind === 'pasture',
      );
      townMilk.visible =
        newEngine !== 'santa-sleigh' &&
        !!pickup &&
        (train.milk.location === 'farm' || train.milk.location === 'station');
      if (pickup) {
        const station = pickup.kind === 'station' || pickup.kind === 'christmas-station';
        place(
          townMilk,
          transformPose(sceneryPose(pickup), {
            x: station ? 11 : 23,
            z: station ? 27 : 12,
            heading: 0,
          }),
          station ? 5.55 : 4.5,
        );
      }
      caps.length = 0;
      capsChanged = true;
      routes.forEach((route, routeIndex) => {
        route.spans.forEach((span, index) => {
          const part = catalog.instance(span);
          place(part, span.start);
          part.userData.selection = { type: 'track', route: routeIndex, index };
          world.add(part);
          trackParts.set(span, part);
          if (span.feature === 'tunnel') {
            const tunnel = catalog.instance('tunnel');
            tunnel.position.x = trackLength('straight') / 2;
            part.add(tunnel);
          } else if (span.feature === 'crossing') {
            const near = part.getObjectByName('near gate')!;
            const far = part.getObjectByName('far gate')!;
            for (const [gate, center] of [
              [near, -12.8],
              [far, 12.8],
            ] as const) {
              const target = new Mesh(gateTarget, gateTargetMaterial);
              target.position.x = center;
              gate.add(target);
            }
            const road = new Group();
            place(road, trackFeaturePose(span));
            road.userData.selection = { type: 'bus', route: routeIndex, index };
            const tilt = new Group();
            const bus = catalog.instance('bus');
            tilt.add(bus);
            road.add(tilt);
            world.add(road);
            crossingParts.set(span, {
              near,
              far,
              tilt,
              bus,
            });
          }
        });
        if (!route.closed) {
          for (const end of trackEnds) {
            caps.push({
              cap: { route: routeIndex, end },
              position: capPosition(route, end),
              route,
            });
          }
        }
      });
      const sceneryBounds: Box3[] = [];
      if (newEngine === 'santa-sleigh') {
        for (const [span, part] of trackParts) {
          const bounds = new Box3().setFromObject(part);
          if (span.feature === 'crossing') bounds.max.y = Math.max(bounds.max.y, 44);
          if (bounds.max.y > 24) flightObstacles.push(bounds);
        }
      }
      if (snowy) {
        for (const [span, part] of trackParts) {
          if (span.feature || !isGroundTrack(span.kind))
            sceneryBounds.push(new Box3().setFromObject(part));
        }
      }
      layout.scenery.forEach((prop, index) => {
        const part = catalog.instance(prop.kind);
        place(part, sceneryPose(prop));
        part.userData.selection = { type: 'scenery', index };
        world.add(part);
        if (snowy) sceneryBounds.push(new Box3().setFromObject(part));
      });
      if (snowy) {
        townSnow?.dispose();
        townSnow = buildDemoSnow(routes, sceneryBounds, {
          material: floor.surface.material,
          halfWidth: floorHalfWidth,
        });
        scene.add(townSnow.group);
      }
      dirty = true;
    },
    showTrackPreview,
    clearTrackPreview,
    flashTrackSnap(joins: readonly Cap[]) {
      snapFeedback.flash(snapPoses(joins), TRACK_HEIGHT + 0.24);
    },
    showEditPreview,
    clearEditPreview,
    hitEditPreview(x: number, y: number) {
      useRay(x, y);
      loopGhost.updateMatrixWorld(true);
      return ray.intersectObjects(loopGhost.children, true).length > 0;
    },
    showLoopPreview,
    clearLoopPreview,
    showSceneryPreview(kind: SceneryKind) {
      showToyPreview(kind);
    },
    positionSceneryPreview: positionToyPreview,
    updateCrossing,
    showFeaturePreview(
      feature: TrackFeature,
      point: Pick<Pose, 'x' | 'z'>,
      span: Route['spans'][number] | undefined,
      valid: boolean,
    ) {
      if (previewTrackPart) previewTrackPart.visible = true;
      previewTrackPart = undefined;
      if (feature === 'crossing' && span && !span.feature) {
        previewTrackPart = trackParts.get(span);
        if (previewTrackPart) previewTrackPart.visible = false;
      }
      showToyPreview(
        feature === 'crossing' && span
          ? { kind: 'straight', variant: span.variant, feature }
          : feature,
      );
      const pose = span
        ? feature === 'crossing'
          ? span.start
          : trackFeaturePose(span)
        : { ...point, heading: 0 };
      if (!span && feature === 'crossing') pose.x -= trackLength('straight') / 2;
      positionToyPreview(pose, valid);
    },
    clearSceneryPreview() {
      if (previewTrackPart) previewTrackPart.visible = true;
      previewTrackPart = undefined;
      sceneryGhost?.removeFromParent();
      sceneryGhost = null;
      previewRecipe = undefined;
      capsChanged = true;
      sceneryFinishes.clear();
      dirty = true;
    },
    select(value: Selection | null) {
      for (const [mesh, material] of highlight) mesh.material = material;
      highlight.clear();
      selectionObject(value)?.traverse((child) => {
        if (!(child instanceof Mesh) || child.material === gateTargetMaterial) return;
        highlight.set(child, child.material);
        child.material = Array.isArray(child.material)
          ? child.material.map(highlightMaterial)
          : highlightMaterial(child.material);
      });
      dirty = true;
    },
    revealSelection(selection: Selection, menu: DOMRectReadOnly) {
      const object = selectionObject(selection);
      if (object) revealAboveMenu([object], menu);
    },
    revealTrain(menu: DOMRectReadOnly) {
      revealAboveMenu(cars, menu);
    },
    restoreSelectionView: cameraMotion.restoreMenuView,
    train(route: Route | undefined, distance: number, moved = 0, moving = false, direction = 1) {
      engine.visible = route !== undefined;
      const santa = engineKind === 'santa-sleigh';
      for (const car of cars.slice(1)) car.visible = !!route && !santa;
      connections.visible = !!route && !santa;
      steam.visible = !!route && !santa && moving && !reducedMotion.matches && !demo;
      if (route) {
        if (santa) {
          animateSantaFlight(
            engine,
            engine.children[0] as Group,
            route,
            distance,
            flightObstacles,
            reducedMotion.matches,
          );
        } else {
          wheelTravel += moved;
          placeCar(engine, route, distance, ENGINE_HALF_WHEELBASE);
          rotateWheels(engine, wheelTravel);
          for (const [index, wagon] of active.entries()) {
            const car = wagons.get(wagon.id)!;
            placeCar(car, route, distance - wagonOffset(index), WAGON_HALF_WHEELBASE);
            rotateWheels(car, wheelTravel);
          }
          const front = new Vector3();
          const rear = new Vector3();
          const axial = new Vector3(1, 0, 0);
          for (let index = 0; index < active.length; index++) {
            const leading = cars[index];
            const trailing = cars[index + 1];
            leading.updateMatrixWorld(true);
            trailing.updateMatrixWorld(true);
            leading.localToWorld(
              front.set(index === 0 ? -30.4 : -25.6, index === 0 ? 10.9 : 10.7, 0),
            );
            trailing.localToWorld(rear.set(25.6, 10.7, 0));
            const bar = connections.children[index];
            bar.position.copy(front).lerp(rear, 0.5);
            const length = front.sub(rear).length();
            bar.scale.x = Math.max(0.1, length);
            if (length > 0.001) bar.quaternion.setFromUnitVectors(axial, front.normalize());
          }
          if (steam.visible) {
            engine.updateMatrixWorld(true);
            for (const [index, node] of steam.children.entries()) {
              const age = (Math.abs(wheelTravel) / 40 + index / 5) % 1;
              node.position.copy(
                engine.localToWorld(new Vector3(15.5 - direction * age * 13, 43 + age * 34, 0)),
              );
              node.scale.setScalar(2 + age * 5);
              (node as Mesh<SphereGeometry, MeshBasicMaterial>).material.opacity = 0.33 * (1 - age);
            }
          }
        }
        const ahead = poseOnRoute(route, distance + 48 * direction);
        cameraMotion.follow({
          y: engine.position.y + 17,
          x: engine.position.x * 0.65 + ahead.x * 0.35,
          z: engine.position.z * 0.65 + ahead.z * 0.35,
        });
      } else cameraMotion.follow(undefined);
      dirty = true;
    },
    trainTail() {
      const tail = cars.at(-1)!;
      const projected = tail.localToWorld(new Vector3(-34, 22, 0)).project(camera);
      const x = ((1 + projected.x) * frameWidth) / 2;
      const y = ((1 - projected.y) * frameHeight) / 2;
      return {
        x,
        y,
        visible:
          tail.visible &&
          x > 26 &&
          x < frameWidth - 26 &&
          y > 80 &&
          y < frameHeight - 150 &&
          Math.abs(projected.z) <= 1,
      };
    },
    hit(x: number, y: number) {
      useRay(x, y);
      const toys = [...world.children, townMilk, ...cars].filter((object) => object.visible);
      const hit = ray.intersectObjects(toys, true).find(({ object }) => {
        for (let node: Object3D | null = object; node; node = node.parent)
          if (!node.visible) return false;
        return true;
      });
      let node: Object3D | null = hit?.object ?? null;
      let crossingGate = false;
      let milk = false;
      while (node && !node.userData.selection) {
        milk ||= node.userData.milk === true;
        crossingGate ||= node.userData.crossingGate === true;
        node = node.parent;
      }
      if (milk || node)
        return { selection: node?.userData.selection as Selection | undefined, crossingGate, milk };
    },
    floorScreenPoint(x: number, z: number) {
      const bounds = canvas.getBoundingClientRect();
      const p = new Vector3(x, 0, z).project(camera);
      return {
        x: bounds.left + ((1 + p.x) * bounds.width) / 2,
        y: bounds.top + ((1 - p.y) * bounds.height) / 2,
      };
    },
    floorPoint(x: number, y: number) {
      useRay(x, y);
      return ray.ray.intersectPlane(ground, new Vector3());
    },
    revealEnd(route: Route, end: TrackEnd) {
      if (route.closed) return;
      cameraMotion.reveal(capPosition(route, end));
    },
    render() {
      if (!dirty) return null;
      if (cameraMoved) {
        const target = controls.target;
        sun.position.set(target.x - 260, 440, target.z + 130);
        sun.target.position.set(target.x, 0, target.z);
        // Keep the play surface under the camera as the railway grows.
        floor.surface.position.x = Math.round(target.x / 600) * 600;
        floor.surface.position.z = Math.round(target.z / 600) * 600;
        const extent = cameraMotion.floorExtent();
        const floorScale = Math.max(1, (extent + 430) / floorHalfWidth);
        floor.surface.scale.setScalar(floorScale);
        if (floorMap && floorRepeat) floorMap.repeat.copy(floorRepeat).multiplyScalar(floorScale);
        capsChanged = true;
        cameraMoved = false;
      }
      renderer.render(scene, camera);
      dirty = false;
      if (!capsChanged) return null;
      capsChanged = false;
      return caps.map(projectCap);
    },
    dispose() {
      snapFeedback.dispose();
      observer.disconnect();
      cameraMotion.dispose();
      controls.dispose();
      ghostMaterial.dispose();
      blockedMaterial.dispose();
      gateTarget.dispose();
      gateTargetMaterial.dispose();
      previewFinishes.forEach((material) => material.dispose());
      tinted.forEach((material) => material.dispose());
      townSnow?.dispose();
      disposeSantaFlight?.();
      floor.group.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        node.geometry.dispose();
        if (node.material !== catalog.palette.floor) {
          node.material.map?.dispose();
          node.material.dispose();
        }
      });
      drawbarGeometry.dispose();
      puffGeometry.dispose();
      steam.children.forEach((node) =>
        (node as Mesh<SphereGeometry, MeshBasicMaterial>).material.dispose(),
      );
      sun.shadow.dispose();
      catalog.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
