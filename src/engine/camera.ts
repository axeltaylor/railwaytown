import { Box3, Vector3, type Object3D, type OrthographicCamera } from 'three';
import type { MapControls } from 'three/addons/controls/MapControls.js';

type FloorPoint = { x: number; z: number };
type CameraPose = { target: Vector3; zoom: number; polar: number; radius: number };
type Motion = { from: CameraPose; to: CameraPose; elapsed: number; duration: number };
const ABOVE_POLAR = 0.002;
const ARROW_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);

export function createCameraMotion(
  camera: OrthographicCamera,
  controls: MapControls,
  canvas: HTMLCanvasElement,
  onFollowStop?: () => void,
  onAboveInterrupt?: (above: boolean) => void,
) {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const listeners = new AbortController();
  const eventOptions = { signal: listeners.signal, capture: true };
  const direction = new Vector3();
  const right = new Vector3();
  const up = new Vector3();
  let motion: Motion | undefined;
  let menuTarget: Vector3 | undefined;
  let following = false;
  let followPoint: FloorPoint | undefined;
  let programmatic = false;
  let returnPolar: number | undefined;

  function pose(): CameraPose {
    direction.copy(camera.position).sub(controls.target);
    return {
      target: controls.target.clone(),
      zoom: camera.zoom,
      polar: Math.atan2(Math.hypot(direction.x, direction.z), direction.y),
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

  function apply(next: CameraPose) {
    direction.copy(camera.position).sub(controls.target);
    const azimuth = Math.atan2(direction.x, direction.z);
    const { radius, far } = clipping(next);
    const horizontal = Math.sin(next.polar) * radius;
    controls.target.copy(next.target);
    camera.position
      .copy(next.target)
      .add(
        direction.set(
          Math.sin(azimuth) * horizontal,
          Math.cos(next.polar) * radius,
          Math.cos(azimuth) * horizontal,
        ),
      );
    camera.zoom = next.zoom;
    camera.far = far;
    camera.updateProjectionMatrix();
    programmatic = true;
    controls.update();
    programmatic = false;
    camera.updateMatrixWorld();
  }

  function animate(changes: Partial<CameraPose>, duration: number) {
    const current = pose();
    const next = { ...current, ...changes };
    motion = undefined;
    if (reducedMotion.matches) apply(next);
    else motion = { from: current, to: next, elapsed: 0, duration };
  }

  function cancelMotion() {
    const interruptedPitch = motion && motion.from.polar !== motion.to.polar;
    motion = undefined;
    if (interruptedPitch) onAboveInterrupt?.(Math.abs(pose().polar - ABOVE_POLAR) < 0.00001);
  }

  function setFollowing(value: boolean) {
    menuTarget = undefined;
    following = value;
    cancelMotion();
  }

  function stopCameraMotion() {
    menuTarget = undefined;
    cancelMotion();
    if (!following) return;
    following = false;
    onFollowStop?.();
  }

  function manualChange() {
    if (!programmatic) stopCameraMotion();
  }

  controls.addEventListener('change', manualChange);
  canvas.addEventListener('wheel', stopCameraMotion, eventOptions);
  canvas.addEventListener(
    'keydown',
    (event) => {
      if (ARROW_KEYS.has(event.key)) stopCameraMotion();
    },
    eventOptions,
  );

  function safeFrame() {
    return {
      left: -0.86,
      right: 0.86,
      bottom: canvas.clientWidth < 0.78 * canvas.clientHeight ? -0.65 : -0.72,
      top: 0.85,
    };
  }

  // Convert a screen-space offset into a pan along the floor, retaining pitch and azimuth.
  function floorPan(x: number, y: number, zoom = camera.zoom) {
    right.setFromMatrixColumn(camera.matrixWorld, 0).setY(0);
    up.setFromMatrixColumn(camera.matrixWorld, 1).setY(0);
    return right
      .clone()
      .multiplyScalar((x * (camera.right - camera.left)) / (2 * zoom))
      .addScaledVector(up, (y * (camera.top - camera.bottom)) / (2 * zoom * up.lengthSq()));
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

  function showTown(objects: Object3D[], immediately = false) {
    const box = new Box3();
    for (const object of objects) if (object.visible) box.expandByObject(object);
    if (box.isEmpty()) return;
    stopCameraMotion();
    camera.updateMatrixWorld();
    const projected = new Box3();
    for (const x of [box.min.x, box.max.x]) {
      for (const y of [box.min.y, box.max.y]) {
        for (const z of [box.min.z, box.max.z])
          projected.expandByPoint(new Vector3(x, y, z).project(camera));
      }
    }
    const size = projected.getSize(new Vector3());
    const center = projected.getCenter(new Vector3());
    const frame = safeFrame();
    const zoom = Math.min(
      controls.maxZoom,
      camera.zoom *
        Math.min((frame.right - frame.left) / size.x, (frame.top - frame.bottom) / size.y),
    );
    const scale = zoom / camera.zoom;
    controls.minZoom = Math.min(controls.minZoom, zoom);
    const delta = floorPan(
      center.x - (frame.left + frame.right) / (2 * scale),
      center.y - (frame.bottom + frame.top) / (2 * scale),
    );
    const radius = Math.max(pose().radius, box.getSize(new Vector3()).length() + 50);
    camera.far = Math.max(camera.far, 2 * radius + 100);
    const changes = { target: controls.target.clone().add(delta), zoom, radius };
    if (immediately) apply({ ...pose(), ...changes });
    else animate(changes, 0.62);
  }

  function setAbove(above: boolean, focus?: FloorPoint) {
    menuTarget = undefined;
    const current = pose();
    const currentDestination = motion?.to.polar ?? current.polar;
    if (above && currentDestination !== ABOVE_POLAR && returnPolar === undefined)
      returnPolar = current.polar;
    const polar = above ? ABOVE_POLAR : (returnPolar ?? current.polar);
    const pan = direction.clone().setY(0).normalize();
    const target = focus
      ? new Vector3(focus.x, current.target.y, focus.z).addScaledVector(
          pan,
          current.target.y * Math.tan(polar),
        )
      : current.target
          .clone()
          .addScaledVector(pan, current.target.y * (Math.tan(polar) - Math.tan(current.polar)));
    animate({ target, polar }, 0.52);
  }

  function updateCamera(elapsed: number) {
    if (motion) {
      motion.elapsed += elapsed;
      const progress = reducedMotion.matches ? 1 : Math.min(motion.elapsed / motion.duration, 1);
      const ease = progress * progress * (3 - 2 * progress);
      const { from, to } = motion;
      apply({
        target: from.target.clone().lerp(to.target, ease),
        zoom: from.zoom + (to.zoom - from.zoom) * ease,
        polar: from.polar + (to.polar - from.polar) * ease,
        radius: from.radius + (to.radius - from.radius) * ease,
      });
      if (progress === 1) motion = undefined;
      return;
    }
    if (!following || !followPoint || !elapsed) return;
    const next = pose();
    if (reducedMotion.matches) {
      const delta = revealDelta(new Vector3(followPoint.x, 0, followPoint.z));
      if (!delta) return;
      next.target.add(delta);
    } else {
      const target = new Vector3(followPoint.x, next.target.y, followPoint.z);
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
    setAbove,
    setFollowing,
    stopCameraMotion,
    updateCamera,
    floorExtent,
    follow(point: FloorPoint | undefined) {
      followPoint = point;
      if (!point && following) stopCameraMotion();
    },
    dispose() {
      listeners.abort();
      controls.removeEventListener('change', manualChange);
    },
  };
}
