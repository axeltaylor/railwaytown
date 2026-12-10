import * as THREE from 'three';

function randomFrom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
}

function grainMap(seed: number, strength: number) {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const random = randomFrom(seed);
  const pixels = ctx.createImageData(size, size);

  function field(columns: number, rows: number) {
    const values = Array.from({ length: columns * rows }, () => random() - 0.5);
    return (u: number, v: number) => {
      const px = u * columns;
      const py = v * rows;
      const x = Math.floor(px);
      const y = Math.floor(py);
      const fx = px - x;
      const fy = py - y;
      const dx = fx * fx * (3 - 2 * fx);
      const dy = fy * fy * (3 - 2 * fy);
      const at = (col: number, row: number) =>
        values[(((row % rows) + rows) % rows) * columns + (((col % columns) + columns) % columns)];
      const top = THREE.MathUtils.lerp(at(x, y), at(x + 1, y), dx);
      const bottom = THREE.MathUtils.lerp(at(x, y + 1), at(x + 1, y + 1), dx);
      return THREE.MathUtils.lerp(top, bottom, dy);
    };
  }

  const warp = field(4, 6);
  const fibers = field(16, 105);
  const pigment = field(7, 11);
  const pores = field(59, 210);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const grain = fibers(u, v + warp(u, v) * 0.052);
      const pore = Math.max(0, pores(u, v) - 0.11);
      const value =
        246 + strength * (pigment(u, v) * 11 + grain * 17 - pore * 19 + (random() - 0.5) * 3);
      const index = (y * size + x) * 4;
      pixels.data[index] = value;
      pixels.data[index + 1] = value - 0.8;
      pixels.data[index + 2] = value - 1.6;
      pixels.data[index + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);

  for (let i = 0; i < 1650; i++) {
    const x = random() * size;
    const y = random() * size;
    const length = 0.75 + random() ** 3 * 24;
    const drift = (random() - 0.5) * length * 0.13;
    ctx.strokeStyle = `rgba(99,60,30,${strength * (0.02 + random() * 0.1)})`;
    ctx.lineWidth = 0.28 + random() * 0.65;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + length * 0.55, y - drift, x + length, y + drift);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 8;
  return map;
}

export function createPalette() {
  const grain = grainMap(1963, 1);
  const pigment = grainMap(223, 0.49);
  const maple = grainMap(8061, 0.9);
  maple.repeat.set(16, 22);
  maple.rotation = 0.14;
  const stained = (color: number, roughness = 0.5) =>
    new THREE.MeshStandardMaterial({ color, map: grain, roughness });
  const painted = (color: number, roughness = 0.45) =>
    new THREE.MeshPhysicalMaterial({
      color,
      map: pigment,
      roughness,
      clearcoat: 0.17,
      clearcoatRoughness: 0.48,
    });
  const toyLacquer = (color: number) =>
    new THREE.MeshStandardMaterial({ color, map: pigment, roughness: 0.61 });
  return {
    wood: stained(0xf0c499),
    lightWood: stained(0xf9d29d, 0.43),
    endGrain: stained(0xdba373, 0.58),
    stationWood: stained(0xf6c48c),
    stationInterior: stained(0x92603e, 0.75),
    windowInterior: stained(0xb58150, 0.72),
    darkWood: stained(0x6a462d, 0.62),
    red: painted(0xc62d27, 0.39),
    roof: painted(0xc73f35, 0.43),
    redShadow: painted(0x70231d, 0.61),
    leaf: painted(0x7d8847, 0.61),
    leafMiddle: painted(0x87904e, 0.59),
    leafTip: painted(0x929850, 0.58),
    petal: painted(0xf18465),
    christmasGreen: painted(0x246b47, 0.56),
    gingerbread: painted(0xb87842, 0.68),
    gold: painted(0xedb34b),
    sleighRed: toyLacquer(0xb92e35),
    sleighHoney: toyLacquer(0xde9a4c),
    sleighCream: toyLacquer(0xffebcc),
    sleighCocoa: toyLacquer(0x6f452e),
    blue: painted(0x66aabb, 0.53),
    teal: painted(0x418c87, 0.5),
    grass: painted(0x91a45b, 0.6),
    road: stained(0x9b8c7c, 0.72),
    stone: stained(0xa6a19a, 0.75),
    snow: stained(0xfff1de, 0.67),
    mountain: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: grain,
      roughness: 0.68,
      vertexColors: true,
    }),
    floor: new THREE.MeshStandardMaterial({ color: 0xf1d3b5, map: maple, roughness: 0.79 }),
  };
}

export type Palette = ReturnType<typeof createPalette>;
