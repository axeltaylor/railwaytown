import { Matrix4, Mesh, Vector3, type Object3D } from 'three';
import type { Manifold, ManifoldToplevel, MeshOptions } from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';

const WELD_EPSILON = 0.00001;
let manifoldModule: Promise<ManifoldToplevel> | undefined;

function loadManifold() {
  manifoldModule ??= import('manifold-3d')
    .then(async ({ default: initialize }) => {
      const module = await initialize(
        import.meta.env.SSR ? undefined : { locateFile: () => wasmUrl },
      );
      module.setup();
      return module;
    })
    .catch((error) => {
      manifoldModule = undefined;
      throw error;
    });
  return manifoldModule;
}

function readMesh(mesh: Mesh, transform: Matrix4): MeshOptions {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  const mirrored = transform.determinant() < 0;
  const point = new Vector3();
  const vertices: number[] = [];
  const indices: number[] = [];
  const welded = new Map<string, number>();
  const remap = Array.from({ length: position.count }, (_, i) => {
    point.fromBufferAttribute(position, i).applyMatrix4(transform);
    // Rotate +90° about X so the display's upward Y becomes print Z.
    const [x, y, z] = [point.x, -point.z, point.y];
    const key = [x, y, z].map((value) => Math.round(value / WELD_EPSILON)).join(',');
    const previous = welded.get(key);
    if (previous !== undefined) return previous;
    const next = vertices.length / 3;
    vertices.push(x, y, z);
    welded.set(key, next);
    return next;
  });
  for (let i = 0; i + 2 < (index?.count ?? position.count); i += 3) {
    const a = remap[index ? index.getX(i) : i];
    const b = remap[index ? index.getX(i + 1) : i + 1];
    const c = remap[index ? index.getX(i + 2) : i + 2];
    if (a !== b && b !== c && c !== a) indices.push(a, mirrored ? c : b, mirrored ? b : c);
  }
  return {
    numProp: 3,
    vertProperties: new Float32Array(vertices),
    triVerts: new Uint32Array(indices),
  };
}

async function union(parts: MeshOptions[], name: string) {
  const module = await loadManifold();
  const solids: Manifold[] = [];
  try {
    for (const [part, mesh] of parts.entries()) {
      try {
        solids.push(new module.Manifold(new module.Mesh(mesh)));
      } catch (error) {
        throw new Error(`${name} contains a surface that cannot be printed (part ${part + 1}).`, {
          cause: error,
        });
      }
    }
    const combined = module.Manifold.union(solids);
    try {
      if (combined.isEmpty()) throw new Error(`${name} has no printable volume.`);
      const components = combined.decompose();
      try {
        if (components.length !== 1)
          throw new Error(`${name} contains ${components.length} separate printable parts.`);
      } finally {
        components.forEach((component) => component.delete());
      }
      return combined.getMesh();
    } finally {
      combined.delete();
    }
  } finally {
    solids.forEach((solid) => solid.delete());
  }
}

function toBinarySTL({ numProp, vertProperties, triVerts }: MeshOptions): Blob {
  let floor = Infinity;
  for (const index of triVerts) floor = Math.min(floor, vertProperties[index * numProp + 2]);
  const triangleCount = triVerts.length / 3;
  const buffer = new ArrayBuffer(84 + triangleCount * 50);
  const stl = new DataView(buffer);
  new Uint8Array(buffer).set(new TextEncoder().encode('railwaytown | millimeters'));

  const normal = new Vector3();
  const edge = new Vector3();
  const corners = [new Vector3(), new Vector3(), new Vector3()];
  let written = 0;
  for (let i = 0; i < triangleCount; i++) {
    corners.forEach((corner, c) => {
      const start = triVerts[i * 3 + c] * numProp;
      corner.set(
        vertProperties[start],
        vertProperties[start + 1],
        Math.fround(vertProperties[start + 2] - floor),
      );
    });
    const [a, b, c] = corners;
    // A boolean intersection may produce edges too short to survive STL's
    // single-precision coordinates. Discard faces with coincident corners.
    if (a.equals(b) || b.equals(c) || c.equals(a)) continue;
    normal.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
    let offset = 84 + written * 50;
    written++;
    for (const vector of [normal, ...corners]) {
      for (const coordinate of [vector.x, vector.y, vector.z]) {
        stl.setFloat32(offset, coordinate, true);
        offset += 4;
      }
    }
  }
  stl.setUint32(80, written, true);
  return new Blob([buffer.slice(0, 84 + written * 50)], { type: 'model/stl' });
}

export async function makeSTL(model: Object3D): Promise<Blob> {
  const parts: MeshOptions[] = [];
  function collect(object: Object3D, parent: Matrix4) {
    if (!object.visible) return;
    const local = object.matrixAutoUpdate
      ? new Matrix4().compose(object.position, object.quaternion, object.scale)
      : object.matrix;
    const transform = new Matrix4().multiplyMatrices(parent, local);
    if (object instanceof Mesh && object.geometry.hasAttribute('position')) {
      const mesh = readMesh(object, transform);
      if (mesh.triVerts.length) parts.push(mesh);
    }
    for (const child of object.children) collect(child, transform);
  }
  collect(model, new Matrix4());
  if (!parts.length) throw new Error('This model has no printable surfaces.');
  // Routed tracks already use a single closed solid and can bypass WASM.
  return toBinarySTL(
    parts.length === 1 ? parts[0] : await union(parts, model.name || 'This model'),
  );
}
