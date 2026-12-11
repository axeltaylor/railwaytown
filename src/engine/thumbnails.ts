import {
  Box3,
  Color,
  DirectionalLight,
  HemisphereLight,
  OrthographicCamera,
  NoToneMapping,
  Scene,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { recipeKey, type Catalog, type Recipe } from './catalog';
import {
  sampleTrack,
  trackLength,
  TRACK_FEATURES,
  TRACK_KINDS,
  TRACK_VARIANTS,
  type TrackKind,
} from '../track/path';
import { SCENERY_KINDS } from '../world/layout';
import { WAGON_KINDS } from '../world/train';

const trackCameraDirection = new Vector3(0.5, 1.5, 2.4).normalize();
const horizontal = new Vector3(0, 1, 0).cross(trackCameraDirection).normalize();
const vertical = new Vector3().crossVectors(trackCameraDirection, horizontal);

export function trackThumbnailAngle(kind: TrackKind) {
  const { x, z } = sampleTrack(kind, trackLength(kind));
  return Math.atan2(-(vertical.x * x + vertical.z * z), horizontal.x * x + horizontal.z * z);
}

export function trayRecipes() {
  const items: Record<string, Recipe> = { engine: 'engine', 'santa-sleigh': 'santa-sleigh' };
  for (const kind of WAGON_KINDS) items[kind] = { wagon: kind, loaded: kind !== 'coach' };
  for (const kind of [...SCENERY_KINDS, ...TRACK_FEATURES]) items[kind] = kind;
  for (const kind of TRACK_KINDS) {
    items[kind] = { kind, variant: 'classic' };
    for (const variant of TRACK_VARIANTS) items[`${variant}/${kind}`] = { kind, variant };
  }
  for (const variant of TRACK_VARIANTS) {
    items[variant] = { kind: 'left', variant };
    items[variant + '/crossing'] = { kind: 'straight', feature: 'crossing', variant };
  }
  return items;
}

export function renderThumbnails(
  renderer: WebGLRenderer,
  catalog: Catalog,
  items: Record<string, Recipe>,
) {
  const scene = new Scene();
  const key = new DirectionalLight(0xffedcd, 2.7);
  key.position.set(-80, 160, 120);
  scene.add(key, new HemisphereLight(0xfff8eb, 0xffddbc, 1.65));
  const size = renderer.getSize(new Vector2());
  const ratio = renderer.getPixelRatio();
  const clearColor = renderer.getClearColor(new Color());
  const alpha = renderer.getClearAlpha();
  const toneMapping = renderer.toneMapping;
  try {
    renderer.toneMapping = NoToneMapping;
    renderer.setPixelRatio(1);
    renderer.setSize(220, 166, false);
    renderer.setClearColor(0, 0);
    const photos: Record<string, string> = {};
    for (const [name, recipe] of Object.entries(items)) {
      const toy = catalog.instance(recipe);
      scene.add(toy);
      const bounds = new Box3().setFromObject(toy);
      const center = bounds.getCenter(new Vector3());
      const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 1400);
      const direction =
        typeof recipe === 'object' && !('wagon' in recipe)
          ? trackCameraDirection
          : new Vector3(1.05, 0.8, 2.3).normalize();
      camera.position.copy(center).addScaledVector(direction, 450);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      // Fit the projected geometry rather than an inflated world bounding cube.
      const extents = new Box3().makeEmpty();
      const vertex = new Vector3();
      toy.traverse((child) => {
        if (!('geometry' in child)) return;
        const mesh = child as import('three').Mesh;
        const positions = mesh.geometry.getAttribute('position');
        for (let i = 0; i < positions.count; i++) {
          vertex
            .fromBufferAttribute(positions, i)
            .applyMatrix4(mesh.matrixWorld)
            .applyMatrix4(camera.matrixWorldInverse);
          extents.expandByPoint(vertex);
        }
      });
      const half =
        Math.max(extents.max.y - extents.min.y, ((extents.max.x - extents.min.x) * 166) / 220) *
        0.55;
      const cx = (extents.max.x + extents.min.x) / 2;
      const cy = (extents.max.y + extents.min.y) / 2;
      camera.left = cx - (half * 220) / 166;
      camera.right = cx + (half * 220) / 166;
      camera.top = cy + half;
      camera.bottom = cy - half;
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      photos[name] = renderer.domElement.toDataURL('image/png');
      photos[recipeKey(recipe)] = photos[name];
      scene.remove(toy);
    }
    return photos;
  } finally {
    renderer.toneMapping = toneMapping;
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.x, size.y, false);
    renderer.setClearColor(clearColor, alpha);
  }
}
