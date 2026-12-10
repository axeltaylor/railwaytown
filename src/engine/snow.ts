import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  type Material,
} from 'three';
import { poseOnRoute, type Route } from '../world/layout';
import { isGroundTrack, sampleTrack, transformPose } from '../track/path';

const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

// Scene-only snow. Never attach these meshes to a catalog recipe: they are
// neither pickable toys nor printable geometry.
export function buildDemoSnow(
  routes: Route[],
  scenery: readonly Box3[],
  floor?: { material: Material; halfWidth: number },
) {
  const snow = new Group();
  snow.name = 'Deep Christmas snow';
  const material = new MeshStandardMaterial({ color: 0xf4f9ff, roughness: 1 });

  function propClearance(x: number, z: number) {
    let distance = Infinity;
    for (const box of scenery) {
      const dx = Math.max(0, box.min.x - x, x - box.max.x);
      const dz = Math.max(0, box.min.z - z, z - box.max.z);
      distance = Math.min(distance, Math.hypot(dx, dz));
    }
    return smooth(distance / 14);
  }

  const centerlines = routes.map((route) => {
    const rows = Math.ceil(route.length / 2.8);
    return Array.from({ length: rows + 1 }, (_, i) =>
      poseOnRoute(route, (i / rows) * route.length),
    );
  });

  // Ground shoulders must not float beside bridges or cover tunnels and roads.
  const groundBands = routes.flatMap((route, index) => {
    const bareGround = (span: Route['spans'][number]) => isGroundTrack(span.kind) && !span.feature;
    if (route.spans.every(bareGround)) return [centerlines[index]];
    return route.spans.filter(bareGround).map((span) => {
      const length = span.end - span.offset;
      const rows = Math.ceil(length / 2.8);
      return Array.from({ length: rows + 1 }, (_, row) => ({
        ...transformPose(span.start, sampleTrack(span.kind, (row / rows) * length)),
        elevation: 0,
      }));
    });
  });
  for (const poses of groundBands) {
    // A thin dusting between the two wheel grooves, with deeper snow along
    // the outside shoulders and a rounded skirt that buries the wooden sides.
    const shoulder = [
      [14.25, 9.95],
      [15.2, 10.45],
      [16.5, 11.1],
      [18.4, 12.65],
      [20.8, 12.15],
      [24.5, 9.7],
      [30.2, 5.9],
      [37, 1.65],
      [42, -0.14],
    ];
    const profiles = [
      shoulder.map(([z, y]) => [-z, y]).reverse(),
      [
        [-8.2, 9.95],
        [-6.8, 10.31],
        [-3.5, 10.45],
        [0, 10.5],
        [3.5, 10.45],
        [6.8, 10.31],
        [8.2, 9.95],
      ],
      shoulder,
    ];
    for (const profile of profiles) {
      const vertices: number[] = [];
      const indices: number[] = [];
      const columns = profile.length;
      for (const [row, pose] of poses.entries()) {
        const angle = (row / (poses.length - 1)) * 2 * Math.PI;
        for (const [z, height] of profile) {
          const point = transformPose(pose, { x: 0, z, heading: 0 });
          const side = Math.sign(z);
          const uneven = 0.65 * Math.sin(angle * 13 + side) + 0.36 * Math.cos(angle * 23 - side);
          const wind = smooth((Math.abs(z) - 15) / 5) * smooth((42 - Math.abs(z)) / 10);
          let y = height + wind * uneven;
          if (Math.abs(z) > 20) y = -0.14 + (y + 0.14) * propClearance(point.x, point.z);
          vertices.push(point.x, y + pose.elevation, point.z);
        }
        if (!row) continue;
        for (let col = 0; col < columns - 1; col++) {
          const a = (row - 1) * columns + col;
          const b = row * columns + col;
          indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const band = new Mesh(geometry, material);
      band.name = 'Snow-covered track';
      band.castShadow = band.receiveShadow = true;
      snow.add(band);
    }
  }

  // Broad, softly rolling drifts turn the flat white floor into a snowy
  // landscape. Flatten the snow beside objects and along the plowed railway.
  const terrain = new PlaneGeometry(650, 650, 130, 130);
  terrain.rotateX(-Math.PI / 2);
  terrain.translate(0, 0, -25);
  const points = terrain.getAttribute('position');
  const samples = centerlines.flat();
  const uv = terrain.getAttribute('uv');
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i);
    const z = points.getZ(i);
    if (floor) uv.setXY(i, 0.5 + x / (2 * floor.halfWidth), 0.5 - z / (2 * floor.halfWidth));
    let nearest = Infinity;
    for (const point of samples) {
      nearest = Math.min(nearest, (x - point.x) ** 2 + (z - point.z) ** 2);
    }
    const trackClearance = smooth((Math.sqrt(nearest) - 31) / 20);
    const edge = smooth((325 - Math.max(Math.abs(x), Math.abs(z + 25))) / 50);
    const hills =
      6.5 +
      2.3 * Math.sin(x * 0.053 + z * 0.039) +
      2.1 * Math.cos(z * 0.076 - x * 0.019) +
      1.1 * Math.sin(x * 0.126 - z * 0.043);
    points.setY(i, -0.14 + Math.max(0, hills) * edge * trackClearance * propClearance(x, z));
  }
  terrain.computeVertexNormals();
  const drifts = new Mesh(terrain, floor?.material ?? material);
  drifts.name = 'Snowdrifts across the village';
  // The snow merges into the flat floor; overlapping shadow casters there
  // create dark speckles that look like dirt rather than snow.
  drifts.receiveShadow = true;
  snow.add(drifts);
  return {
    group: snow,
    dispose() {
      snow.removeFromParent();
      snow.traverse((node) => {
        if (node instanceof Mesh) node.geometry.dispose();
      });
      material.dispose();
    },
  };
}
