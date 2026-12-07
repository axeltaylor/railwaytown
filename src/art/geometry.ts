import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const object = new THREE.Mesh(geometry, material);
  object.castShadow = true;
  object.receiveShadow = true;
  return object;
}

export function place<T extends THREE.Object3D>(
  group: THREE.Group,
  object: T,
  x: number,
  y: number,
  z: number,
) {
  object.position.set(x, y, z);
  group.add(object);
  return object;
}

export function profiled(
  shape: THREE.Shape,
  depth: number,
  bevel: number,
  material: THREE.Material,
) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2 + bevel);
  const uv = geometry.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 75, uv.getY(i) / 38);
  return mesh(geometry, material);
}

export function roundedRect(
  shape: THREE.Path,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  shape.moveTo(x + r, y);
  shape.lineTo(x + w - r, y);
  shape.quadraticCurveTo(x + w, y, x + w, y + r);
  shape.lineTo(x + w, y + h - r);
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  shape.lineTo(x + r, y + h);
  shape.quadraticCurveTo(x, y + h, x, y + h - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  shape.closePath();
}

export function block(w: number, h: number, d: number, r: number, material: THREE.Material) {
  const bevel = Math.min(r, w * 0.18, h * 0.32, d * 0.26);
  const geometry = new RoundedBoxGeometry(w, h, d, 2, bevel);
  const uv = geometry.attributes.uv!;
  for (const [face, { start, count }] of geometry.groups.entries()) {
    const horizontal = face < 2 ? d : w;
    const vertical = face === 2 || face === 3 ? d : h;
    for (let i = start; i < start + count; i++) {
      uv.setXY(i, (uv.getX(i) * horizontal) / 75, (uv.getY(i) * vertical) / 38);
    }
  }
  return mesh(geometry, material);
}

export function turned(profile: number[][], material: THREE.Material, segments = 28) {
  const geometry = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  return mesh(geometry, material);
}
