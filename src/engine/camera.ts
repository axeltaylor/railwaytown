import { Box3, Vector3, type Object3D, type OrthographicCamera } from 'three';
import type { MapControls } from 'three/addons/controls/MapControls.js';

type FloorPoint = { x: number; z: number };
type FollowPoint = FloorPoint & { y: number };
export type CameraAngle = 'tabletop' | 'above' | 'train';
type CameraPose = { target: Vector3; zoom: number; polar: number; azimuth: number; radius: number };
type ScreenPoint = { x: number; y: number };
type TouchPair = ScreenPoint & { span: number; angle: number };
type TouchAnchor = { point: FloorPoint; screen: ScreenPoint };
type Motion = {
  from: CameraPose;
  to: CameraPose;
  elapsed: number;
  duration: number;
  anchor?: TouchAnchor;
};
const QUARTER_TURN = Math.PI / 2;
const TWIST_SLOP = Math.PI / 36;
const MIN_SPAN = 24;
const angleDelta = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ABOVE_POLAR = 0.002;
// A low, toy-level angle that still has a usable view of the floor and track.
const TRAIN_POLAR = Math.PI * 0.38;
const ARROW_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

export function createCameraMotion(
  camera: OrthographicCamera,
  controls: MapControls,
  canvas: HTMLCanvasElement,
  onFollowStop?: () => void,
  onAngleChange?: (angle: CameraAngle) => void,
) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const eventOptions = { signal: listeners.signal, capture: true };
  const direction = new Vector3();
  const lastTarget = controls.target.clone();
  let motion: Motion | undefined;
  let menuTarget: Vector3 | undefined;
  let following = false;
  let followPoint: FollowPoint | undefined;
  let programmatic = false;
  let tabletopPolar: number | undefined;
  let returnZoom: number | undefined;
  let angle: CameraAngle = 'tabletop';
  let interacting = false;
  const touches = new Map<number, ScreenPoint>();
  let drag: { previous: ScreenPoint; moved: boolean } | undefined;
  let pinch: { start: TouchPair; previous: TouchPair; turn: number; rotating: boolean } | undefined;
  let settleAt: ScreenPoint | undefined;
  let turnOrigin: number | undefined;

  function pose(): CameraPose {
    direction.copy(camera.position).sub(controls.target);
    return {
      target: controls.target.clone(),
      zoom: camera.zoom,
      polar: Math.atan2(Math.hypot(direction.x, direction.z), direction.y),
      azimuth: Math.atan2(direction.x, direction.z),
      radius: direction.length(),
    };
  }

  function verticalExtent(zoom: number) {
    return Math.max(Math.abs(camera.top), Math.abs(camera.bottom)) / zoom;
  }

  function clipping(next: CameraPose) {
    const floorDepth = (verticalExtent(next.zoom) + Math.abs(next.target.y)) * Math.tan(next.polar);
    const radius = Math.max(next.radius, floorDepth + 30);
    const far = Math.max(camera.far, radius + floorDepth + 250);
    return { radius, far };
  }

  function positionCamera(view: OrthographicCamera, next: CameraPose) {
    const { radius, far } = clipping(next);
    const horizontal = Math.sin(next.polar) * radius;
    view.position
      .copy(next.target)
      .add(
        direction.set(
          Math.sin(next.azimuth) * horizontal,
          Math.cos(next.polar) * radius,
          Math.cos(next.azimuth) * horizontal,
        ),
      );
    view.zoom = next.zoom;
    view.far = far;
    view.updateProjectionMatrix();
    view.lookAt(next.target);
    view.updateMatrixWorld();
  }

  function apply(next: CameraPose) {
    const zoomChanged = camera.zoom !== next.zoom;
    controls.target.copy(next.target);
    positionCamera(camera, next);
    programmatic = true;
    controls.update();
    // OrbitControls does not emit for a zoom value set outside its own update.
    if (zoomChanged) controls.dispatchEvent({ type: 'change' });
    programmatic = false;
    lastTarget.copy(controls.target);
    camera.updateMatrixWorld();
  }

  function animate(
    changes: Partial<CameraPose>,
    duration: number,
    immediately = false,
    anchor?: TouchAnchor,
  ) {
    const current = pose();
    const next = { ...current, ...changes };
    const turn = next.azimuth - current.azimuth;
    // Take the short path even when a quarter turn crosses the ±π seam.
    next.azimuth = current.azimuth + angleDelta(turn);
    motion = undefined;
    if (immediately || reducedMotion.matches) apply(next);
    else motion = { from: current, to: next, elapsed: 0, duration, anchor };
  }

  function changeAngle(next: CameraAngle) {
    if (angle === next) return;
    angle = next;
    onAngleChange?.(angle);
  }

  function cancelMotion() {
    const interruptedPitch = motion && motion.from.polar !== motion.to.polar;
    motion = undefined;
    if (interruptedPitch) {
      const polar = pose().polar;
      changeAngle(
        Math.abs(polar - ABOVE_POLAR) < 0.00001
          ? 'above'
          : Math.abs(polar - TRAIN_POLAR) < 0.00001
            ? 'train'
            : 'tabletop',
      );
    }
  }

  function setFollowing(value: boolean) {
    menuTarget = undefined;
    cancelMotion();
    following = value;
    // While following, a pinch or wheel zoom changes distance, not the target.
    controls.zoomToCursor = !value;
    if (value && followPoint) {
      const current = pose();
      animate({ target: followTarget(current) }, 0.4);
    }
  }

  function stopCameraMotion() {
    menuTarget = undefined;
    cancelMotion();
    if (!following) return;
    following = false;
    controls.zoomToCursor = true;
    onFollowStop?.();
  }

  function manualChange() {
    if (!programmatic) {
      // Centered zoom leaves the target untouched; a deliberate pan releases the train.
      if (following && lastTarget.distanceToSquared(controls.target) < 0.001) cancelMotion();
      else stopCameraMotion();
    }
    lastTarget.copy(controls.target);
  }

  function startInteraction() {
    interacting = true;
  }
  function endInteraction() {
    interacting = false;
  }
  function touchPair(): TouchPair {
    const [a, b] = touches.values();
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      span: Math.hypot(b.x - a.x, b.y - a.y),
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  function nearestTurn(azimuth: number) {
    turnOrigin ??= azimuth;
    return turnOrigin + Math.round((azimuth - turnOrigin) / QUARTER_TURN) * QUARTER_TURN;
  }

  function screenOffset(point: ScreenPoint) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (2 * (point.x - rect.left)) / rect.width - 1,
      y: 1 - (2 * (point.y - rect.top)) / rect.height,
    };
  }

  function touchAnchor(view: CameraPose, point: ScreenPoint): TouchAnchor {
    const screen = screenOffset(point);
    const center = floorCenter(view);
    const offset = floorPan(screen.x, screen.y, view.zoom, view);
    return { screen, point: { x: center.x + offset.x, z: center.z + offset.z } };
  }

  function anchoredTarget(view: CameraPose, anchor: TouchAnchor) {
    return centerOn(view, anchor.point).sub(
      floorPan(anchor.screen.x, anchor.screen.y, view.zoom, view),
    );
  }

  function transformTouch(previous: ScreenPoint, next: ScreenPoint, scale = 1, turn = 0) {
    const current = pose();
    const view = {
      ...current,
      azimuth: current.azimuth + turn,
      zoom: Math.max(controls.minZoom, Math.min(controls.maxZoom, current.zoom * scale)),
    };
    const anchor = touchAnchor(current, previous);
    anchor.screen = screenOffset(next);
    view.target = following ? followTarget(view) : anchoredTarget(view, anchor);
    apply(view);
  }

  function resetTouchPoints() {
    drag = undefined;
    pinch = undefined;
    if (touches.size === 1) drag = { previous: touches.values().next().value!, moved: false };
    else if (touches.size === 2) {
      turnOrigin ??= pose().azimuth;
      const pair = touchPair();
      pinch = { start: pair, previous: pair, turn: 0, rotating: false };
    }
  }

  // Pointer events for the two fingers arrive separately. Sample the pair together
  // once per frame so a symmetric pinch/twist does not briefly look like a pan.
  function flushTouch() {
    if (drag && touches.size === 1) {
      const next = touches.values().next().value!;
      const shift = Math.hypot(next.x - drag.previous.x, next.y - drag.previous.y);
      if (!shift || (!drag.moved && shift <= 7)) return;
      const current = pose();
      stopCameraMotion();
      transformTouch(drag.previous, next);
      drag = { previous: next, moved: true };
      if (
        turnOrigin !== undefined &&
        Math.abs(angleDelta(current.azimuth - nearestTurn(current.azimuth))) > 0.0001
      )
        settleAt = next;
    } else if (pinch && touches.size === 2) {
      const next = touchPair();
      const previous = pinch.previous;
      const shift = Math.hypot(next.x - previous.x, next.y - previous.y);
      const scale = Math.max(MIN_SPAN, next.span) / Math.max(MIN_SPAN, previous.span);
      const rotation =
        next.span >= MIN_SPAN && previous.span >= MIN_SPAN
          ? angleDelta(next.angle - previous.angle)
          : 0;
      if (!shift && scale === 1 && !rotation) return;
      pinch.turn += rotation;
      let turn = pinch.rotating ? rotation : 0;
      if (!pinch.rotating && Math.abs(pinch.turn) >= TWIST_SLOP) {
        pinch.rotating = true;
        turn = pinch.turn;
      }
      if (following) {
        const drift = Math.hypot(next.x - pinch.start.x, next.y - pinch.start.y);
        // Keep following during a pinch or twist; only a deliberate translation
        // takes the camera away from the train.
        const differential = Math.hypot(
          next.span * Math.cos(next.angle) - pinch.start.span * Math.cos(pinch.start.angle),
          next.span * Math.sin(next.angle) - pinch.start.span * Math.sin(pinch.start.angle),
        );
        if (drift > Math.max(18, differential * 0.35)) stopCameraMotion();
      }
      if (shift || scale !== 1 || turn) {
        menuTarget = undefined;
        cancelMotion();
        if (!following || scale !== 1 || turn) transformTouch(previous, next, scale, turn);
        const current = pose();
        if (
          pinch.rotating ||
          Math.abs(angleDelta(current.azimuth - nearestTurn(current.azimuth))) > 0.0001
        )
          settleAt = next;
      }
      pinch.previous = next;
    }
  }

  function settleTurn() {
    if (!settleAt) return;
    const current = pose();
    const azimuth = nearestTurn(current.azimuth);
    const anchor = touchAnchor(current, settleAt);
    settleAt = undefined;
    if (Math.abs(angleDelta(azimuth - current.azimuth)) < 0.0001) return;
    const next = { ...current, azimuth };
    next.target = following ? followTarget(next) : anchoredTarget(next, anchor);
    animate(next, 0.24, false, following ? undefined : anchor);
  }

  // MapControls still owns mouse and keyboard input. Own the whole touch
  // session here so pan, pinch and twist never compete over the camera.
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      if (event.pointerType !== 'touch') return;
      if (!touches.size) {
        if (!controls.enabled || interacting) return;
        controls.enabled = false;
        settleAt = undefined;
      } else flushTouch();
      canvas.setPointerCapture(event.pointerId);
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      resetTouchPoints();
    },
    eventOptions,
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (!touches.has(event.pointerId)) return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    },
    eventOptions,
  );
  function endTouch(event: PointerEvent) {
    if (!touches.has(event.pointerId)) return;
    flushTouch();
    touches.delete(event.pointerId);
    resetTouchPoints();
    if (!touches.size) {
      controls.enabled = true;
      settleTurn();
    }
  }
  canvas.addEventListener('pointerup', endTouch, eventOptions);
  canvas.addEventListener('pointercancel', endTouch, eventOptions);
  canvas.addEventListener('lostpointercapture', endTouch, eventOptions);
  controls.addEventListener('change', manualChange);
  controls.addEventListener('start', startInteraction);
  controls.addEventListener('end', endInteraction);
  canvas.addEventListener(
    'keydown',
    (event) => {
      if (ARROW_KEYS.has(event.key)) stopCameraMotion();
    },
    eventOptions,
  );

  function safeFrame() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    let bottom = width < 0.78 * height ? -0.65 : -0.72;
    const tray = canvas.parentElement?.querySelector('.toy-bottom');
    if (tray && height) {
      const rect = tray.getBoundingClientRect();
      // Account for the actual tray, including a tall choice panel on a phone.
      if (rect.height) {
        const trayTop = rect.top - canvas.getBoundingClientRect().top;
        bottom = Math.max(bottom, Math.min(0.48, 1 - (2 * (trayTop - 14)) / height));
      }
    }
    return { left: -0.86, right: 0.86, bottom, top: 0.85 };
  }

  // Convert a screen-space offset to a pan along the floor at a given angle.
  function floorPan(x: number, y: number, zoom = camera.zoom, view = pose()) {
    const horizontal = (x * (camera.right - camera.left)) / (2 * zoom);
    const depth = (y * (camera.top - camera.bottom)) / (2 * zoom * Math.cos(view.polar));
    return new Vector3(
      Math.cos(view.azimuth) * horizontal - Math.sin(view.azimuth) * depth,
      0,
      -Math.sin(view.azimuth) * horizontal - Math.cos(view.azimuth) * depth,
    );
  }

  function floorCenter(view: CameraPose) {
    const offset = view.target.y * Math.tan(view.polar);
    return {
      x: view.target.x - Math.sin(view.azimuth) * offset,
      z: view.target.z - Math.cos(view.azimuth) * offset,
    };
  }

  function centerOn(view: CameraPose, focus: FloorPoint & { y?: number }) {
    const offset = (view.target.y - (focus.y ?? 0)) * Math.tan(view.polar);
    return new Vector3(
      focus.x + Math.sin(view.azimuth) * offset,
      view.target.y,
      focus.z + Math.cos(view.azimuth) * offset,
    );
  }

  function followTarget(view: CameraPose) {
    if (!followPoint) return view.target.clone();
    const frame = safeFrame();
    return centerOn(view, followPoint).sub(
      floorPan((frame.left + frame.right) / 2, (frame.bottom + frame.top) / 2, view.zoom, view),
    );
  }

  function revealDelta(point: Vector3) {
    camera.updateMatrixWorld();
    const projected = point.clone().project(camera);
    const frame = safeFrame();
    const x = projected.x - Math.max(frame.left, Math.min(frame.right, projected.x));
    const y = projected.y - Math.max(frame.bottom, Math.min(frame.top, projected.y));
    return x || y ? floorPan(x, y) : undefined;
  }

  function reveal(point: Vector3) {
    const delta = revealDelta(point);
    if (!delta) return;
    stopCameraMotion();
    animate({ target: controls.target.clone().add(delta) }, 0.34);
  }

  function revealAbove(lift: number) {
    const original = menuTarget ?? controls.target.clone();
    stopCameraMotion();
    menuTarget = original;
    animate({ target: controls.target.clone().add(floorPan(0, -lift)) }, 0.28);
  }

  function restoreMenuView() {
    if (!menuTarget) return;
    const target = menuTarget;
    menuTarget = undefined;
    animate({ target }, 0.24);
  }

  function frameOffset(x: number, y: number, zoom: number) {
    stopCameraMotion();
    animate({ target: controls.target.clone().add(floorPan(x, y, zoom)), zoom }, 0.45);
  }

  function showTown(objects: Object3D[], immediately = false, onlyIfNeeded = false) {
    const box = new Box3();
    for (const object of objects) if (object.visible) box.expandByObject(object);
    if (box.isEmpty()) return;
    const fromTrain = angle === 'train' || returnZoom !== undefined;
    stopCameraMotion();
    const current = pose();
    const base = {
      ...current,
      polar: fromTrain ? (tabletopPolar ?? current.polar) : current.polar,
    };
    const projection = camera.clone();
    positionCamera(projection, base);
    const projected = new Box3();
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z])
          projected.expandByPoint(new Vector3(x, y, z).project(projection));
      }
    }
    const frame = safeFrame();
    if (
      onlyIfNeeded &&
      projected.min.x >= frame.left &&
      projected.max.x <= frame.right &&
      projected.min.y >= frame.bottom &&
      projected.max.y <= frame.top
    )
      return;
    const size = projected.getSize(new Vector3());
    const center = projected.getCenter(new Vector3());
    const zoom = Math.min(
      controls.maxZoom,
      base.zoom *
        Math.min(
          (frame.right - frame.left) / Math.max(size.x, 0.00001),
          (frame.top - frame.bottom) / Math.max(size.y, 0.00001),
        ),
    );
    const scale = zoom / base.zoom;
    controls.minZoom = Math.min(controls.minZoom, zoom);
    const delta = floorPan(
      center.x - (frame.left + frame.right) / (2 * scale),
      center.y - (frame.bottom + frame.top) / (2 * scale),
      base.zoom,
      base,
    );
    const radius = Math.max(base.radius, box.getSize(new Vector3()).length() + 50);
    camera.far = Math.max(camera.far, 2 * radius + 100);
    if (fromTrain) {
      returnZoom = undefined;
      changeAngle('tabletop');
    }
    animate({ ...base, target: base.target.clone().add(delta), zoom, radius }, 0.62, immediately);
  }

  function setAngle(next: CameraAngle, focus?: FloorPoint, immediately = false) {
    menuTarget = undefined;
    const current = pose();
    tabletopPolar ??= current.polar;
    const polar = next === 'above' ? ABOVE_POLAR : next === 'train' ? TRAIN_POLAR : tabletopPolar;
    let zoom = current.zoom;
    if (next === 'train') {
      returnZoom ??= current.zoom;
      zoom = Math.max(
        controls.minZoom,
        Math.min(controls.maxZoom, (camera.right - camera.left) / 220),
      );
    } else if (returnZoom !== undefined) {
      zoom = returnZoom;
      returnZoom = undefined;
    }
    const destination = { ...current, polar, zoom };
    destination.target =
      next === 'train' && followPoint
        ? followTarget(destination)
        : centerOn(destination, focus ?? floorCenter(current));
    changeAngle(next);
    animate(destination, 0.52, immediately);
  }

  function zoomBy(factor: number) {
    menuTarget = undefined;
    const base = motion?.to ?? pose();
    const zoom = Math.max(controls.minZoom, Math.min(controls.maxZoom, base.zoom * factor));
    if (zoom === base.zoom) return;
    const next = { ...base, zoom };
    if (following) next.target = followTarget(next);
    animate(next, 0.18);
  }

  function rotateTable(step: number, focus?: FloorPoint) {
    menuTarget = undefined;
    const base = motion?.to ?? pose();
    const next = { ...base, azimuth: nearestTurn(base.azimuth) + step * QUARTER_TURN };
    next.target = following ? followTarget(next) : centerOn(next, focus ?? floorCenter(base));
    animate(next, 0.48);
  }

  function updateCamera(elapsed: number) {
    if (touches.size) {
      flushTouch();
      return;
    }
    if (interacting) return;
    if (motion) {
      motion.elapsed += elapsed;
      const progress = reducedMotion.matches ? 1 : Math.min(motion.elapsed / motion.duration, 1);
      const ease = progress * progress * (3 - 2 * progress);
      const { from, to } = motion;
      const next = {
        target: from.target.clone().lerp(to.target, ease),
        zoom: from.zoom + (to.zoom - from.zoom) * ease,
        polar: from.polar + (to.polar - from.polar) * ease,
        azimuth: from.azimuth + (to.azimuth - from.azimuth) * ease,
        radius: from.radius + (to.radius - from.radius) * ease,
      };
      if (motion.anchor) next.target = anchoredTarget(next, motion.anchor);
      apply(next);
      if (progress === 1) motion = undefined;
      return;
    }
    if (!following || !followPoint || !elapsed) return;
    const next = pose();
    if (reducedMotion.matches) {
      const delta = revealDelta(new Vector3(followPoint.x, followPoint.y, followPoint.z));
      if (!delta) return;
      next.target.add(delta);
    } else {
      const target = followTarget(next);
      if (target.distanceToSquared(next.target) < 0.01) return;
      next.target.lerp(target, 1 - Math.exp(-3.2 * elapsed));
    }
    apply(next);
  }

  function floorExtent() {
    const current = pose();
    const { radius, far } = clipping(current);
    if (radius > current.radius + 0.01 || far > camera.far) apply(current);
    const width = Math.max(Math.abs(camera.left), Math.abs(camera.right)) / camera.zoom;
    const height = verticalExtent(camera.zoom) / Math.cos(current.polar);
    const centerOffset = Math.abs(current.target.y) * Math.tan(current.polar);
    return Math.hypot(width, height) + centerOffset;
  }

  return {
    showTown,
    reveal,
    revealAbove,
    restoreMenuView,
    frameOffset,
    setAngle,
    rotateTable,
    zoomBy,
    safeFrame,
    setFollowing,
    stopCameraMotion,
    updateCamera,
    floorExtent,
    follow(point: FollowPoint | undefined) {
      followPoint = point;
      if (!point && following) stopCameraMotion();
    },
    dispose() {
      listeners.abort();
      controls.removeEventListener('change', manualChange);
      controls.removeEventListener('start', startInteraction);
      controls.removeEventListener('end', endInteraction);
    },
  };
}
