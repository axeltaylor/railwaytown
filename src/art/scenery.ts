import * as THREE from 'three';
import { block, mesh, place, profiled, turned } from './geometry';
import type { Palette } from './materials';

export function buildTree(palette: Palette) {
  const tree = new THREE.Group();
  tree.name = 'Turned wooden evergreen';
  tree.add(
    turned(
      [
        [0, 0],
        [5.4, 0],
        [6.3, 0.4],
        [6.8, 1.3],
        [6.35, 7.5],
        [5.25, 16],
        [0, 16],
      ],
      palette.wood,
      32,
    ),
  );
  tree.add(
    turned(
      [
        [0, 11],
        [8, 11],
        [13.5, 11.6],
        [16.4, 12.5],
        [18.5, 14.2],
        [19.25, 16.9],
        [19.15, 19.3],
        [18.1, 23],
        [16.5, 26.4],
        [14.2, 30],
        [11.4, 34],
        [7, 37.6],
        [0, 38.5],
      ],
      palette.leaf,
      40,
    ),
  );
  tree.add(
    turned(
      [
        [0, 25.8],
        [7.6, 25.8],
        [12.4, 26.2],
        [15.2, 27.1],
        [16.45, 28.7],
        [16.58, 31.2],
        [16, 33.6],
        [14.5, 36.5],
        [12.8, 39.5],
        [10.55, 42.8],
        [7.4, 46.5],
        [3.3, 49.2],
        [0, 49.8],
      ],
      palette.leafMiddle,
      40,
    ),
  );
  tree.add(
    turned(
      [
        [0, 39.4],
        [5.3, 39.4],
        [9.4, 39.8],
        [11.6, 40.7],
        [12.35, 42.1],
        [12.45, 44],
        [11.9, 45.9],
        [10.5, 48.8],
        [8.9, 51.8],
        [6.8, 55.2],
        [4.6, 57.8],
        [2.4, 59.4],
        [0, 60],
      ],
      palette.leafTip,
      36,
    ),
  );
  return tree;
}

function halfCircle(shape: THREE.Path, x: number, y: number, radius: number, direction: number) {
  const segments = 16;
  for (let i = 1; i < segments; i++) {
    const angle = (Math.PI * i) / segments;
    shape.lineTo(x + direction * radius * Math.cos(angle), y + radius * Math.sin(angle));
  }
  shape.lineTo(x - direction * radius, y);
}

function arch(shape: THREE.Path, x: number, y: number, radius: number, spring: number) {
  shape.moveTo(x - radius, y);
  shape.lineTo(x + radius, y);
  shape.lineTo(x + radius, y + spring);
  halfCircle(shape, x, y + spring, radius, 1);
  shape.lineTo(x - radius, y);
  shape.closePath();
}

function stationFacade(palette: Palette) {
  const facade = new THREE.Shape();
  facade.moveTo(-37.3, 8);
  facade.lineTo(-10.2, 8);
  facade.lineTo(-10.2, 24.7);
  halfCircle(facade, 0, 24.7, 10.2, -1);
  facade.lineTo(10.2, 8);
  facade.lineTo(37.3, 8);
  facade.lineTo(37.3, 38.1);
  facade.lineTo(0, 59.4);
  facade.lineTo(-37.3, 38.1);
  facade.closePath();

  for (const center of [-29.3, -18.9, 18.9, 29.3]) {
    const window = new THREE.Path();
    // Stagger the windows by a fraction of a millimeter to keep the cap
    // triangulation from joining collinear edges across separate apertures.
    arch(window, center, 15.8 + center * 0.0035, 3.25, 7.45);
    facade.holes.push(window);
  }
  return profiled(facade, 5.2, 0.75, palette.stationWood);
}

function stationRoof(material: THREE.Material) {
  const roof = new THREE.Shape();
  roof.moveTo(-42.45, 39.7);
  roof.lineTo(-2.2, 64.9);
  roof.quadraticCurveTo(0, 66.15, 2.2, 64.9);
  roof.lineTo(42.45, 39.7);
  roof.quadraticCurveTo(43.2, 38.8, 42.7, 37);
  roof.lineTo(40.9, 35.1);
  roof.lineTo(0, 59.8);
  roof.lineTo(-40.9, 35.1);
  roof.lineTo(-42.7, 37);
  roof.quadraticCurveTo(-43.2, 38.8, -42.45, 39.7);
  roof.closePath();
  return profiled(roof, 43.8, 1.22, material);
}

function addClock(group: THREE.Group, palette: Palette) {
  const face = turned(
    [
      [0, -1.5],
      [7.65, -1.5],
      [8.6, -0.9],
      [8.88, 0],
      [8.7, 0.85],
      [8.1, 1.35],
      [0, 1.35],
    ],
    palette.lightWood,
    44,
  );
  place(group, face, 0, 47.15, 18.7).rotation.x = Math.PI / 2;

  const tick = block(0.48, 1.65, 0.25, 0.13, palette.darkWood);
  for (let hour = 0; hour < 12; hour++) {
    const angle = (hour * Math.PI) / 6;
    place(
      group,
      tick.clone(),
      Math.sin(angle) * 6.62,
      47.15 + Math.cos(angle) * 6.62,
      20.09,
    ).rotation.z = -angle;
  }
  const short = place(group, block(0.87, 4.1, 0.34, 0.18, palette.darkWood), 1.25, 48.6, 20.14);
  short.rotation.z = -0.79;
  const long = place(group, block(0.7, 5.5, 0.34, 0.16, palette.darkWood), -1.75, 48.85, 20.17);
  long.rotation.z = 0.83;
  const spindle = turned(
    [
      [0, -0.2],
      [0.85, -0.2],
      [1, 0.15],
      [0.75, 0.48],
      [0, 0.48],
    ],
    palette.darkWood,
    16,
  );
  place(group, spindle, 0, 47.15, 20.25).rotation.x = Math.PI / 2;
}

export function buildStation(palette: Palette) {
  const station = new THREE.Group();
  station.name = 'Wooden railway station';
  place(station, block(110, 8.8, 48, 4.1, palette.wood), 0, 4.4, -0.6);
  place(station, block(38, 2.9, 12.6, 1.0, palette.lightWood), 0, 1.45, 24.7);
  place(station, block(36.8, 2.9, 10.3, 1.0, palette.lightWood), 0, 4.1, 22.85);
  place(station, block(35.9, 2.9, 7.1, 1.0, palette.lightWood), 0, 6.75, 21.3);

  place(station, block(70, 31, 17.4, 1.5, palette.stationWood), 0, 23.8, -1.2);
  for (const x of [-34.2, 34.2]) {
    place(station, block(5.2, 31, 34.5, 0.95, palette.stationWood), x, 23.8, -1.18);
  }
  place(station, stationFacade(palette), 0, 0, 15.2);
  place(station, stationFacade(palette), 0, 0, -17.48).rotation.y = Math.PI;
  place(station, block(24, 28.1, 2.4, 0.64, palette.stationInterior), 0, 22.35, 7.3);
  for (const x of [-24.3, 24.3]) {
    place(station, block(22, 17.8, 2.15, 0.55, palette.windowInterior), x, 23.5, 7.55);
  }
  const column = turned(
    [
      [0, 0],
      [4.05, 0],
      [4.35, 0.63],
      [4.35, 3],
      [3.3, 3.75],
      [2.35, 4.6],
      [2.62, 11.7],
      [2.9, 22.7],
      [3.95, 23.65],
      [4.35, 25],
      [4.35, 27.4],
      [0, 27.4],
    ],
    palette.lightWood,
    28,
  );

  for (const x of [-46.7, 46.7]) {
    place(station, column.clone(), x, 8.8, 15.5);
    place(station, column.clone(), x, 8.8, -15.5);
    place(station, block(23.3, 5.5, 43.5, 2.2, palette.roof), x, 36.9, -0.75);
  }

  place(station, stationRoof(palette.roof), 0, 0, -0.75);
  addClock(station, palette);
  return station;
}

/** Same familiar station, with four printable festive color regions. */
export function buildChristmasStation(palette: Palette) {
  const festive = {
    ...palette,
    wood: palette.snow,
    lightWood: palette.gold,
    stationWood: palette.christmasGreen,
    stationInterior: palette.red,
    windowInterior: palette.gold,
    darkWood: palette.red,
    roof: palette.red,
  };
  const original = buildStation(festive);
  const station = new THREE.Group();
  station.name = 'Christmas station';
  const snow = new THREE.Group();
  snow.name = 'Snow-covered platform and roof';
  const green = new THREE.Group();
  green.name = 'Evergreen walls and wreaths';
  const red = new THREE.Group();
  red.name = 'Red roof and festive trim';
  const gold = new THREE.Group();
  gold.name = 'Gold columns and clock';
  station.add(snow, green, red, gold);
  for (const child of [...original.children]) {
    if (!(child instanceof THREE.Mesh)) continue;
    const group =
      child.material === palette.snow
        ? snow
        : child.material === palette.christmasGreen
          ? green
          : child.material === palette.red
            ? red
            : gold;
    group.add(child);
  }
  // Thick snow caps follow the pitched roof and the two side canopies.
  const cap = stationRoof(palette.snow);
  cap.scale.set(0.997, 1, 0.98);
  place(snow, cap, 0, 3.1, -0.75);
  for (const x of [-46.7, 46.7]) {
    place(snow, block(22.6, 3.8, 42.7, 1.25, palette.snow), x, 40.9, -0.75);
  }
  const wreath = mesh(new THREE.TorusGeometry(3.15, 1.15, 12, 32), palette.christmasGreen);
  for (const x of [-24.3, 24.3]) {
    for (const side of [-1, 1]) {
      const z = side > 0 ? 17.45 : -19.73;
      place(green, wreath.clone(), x, 33.6, z);
      for (const offset of [-1.15, 1.15]) {
        const bow = place(
          red,
          mesh(new THREE.SphereGeometry(1.55, 16, 12), palette.red),
          x + offset,
          30.65,
          z + side * 0.6,
        );
        bow.scale.set(1.15, 0.9, 0.9);
      }
      place(
        gold,
        mesh(new THREE.SphereGeometry(0.95, 16, 12), palette.gold),
        x,
        30.65,
        z + side * 1.15,
      );
    }
  }
  return station;
}

function makeWindowLight() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.translate(128, 128);
  ctx.rotate(-0.57);
  ctx.scale(1, 0.87);
  ctx.filter = 'blur(3px)';
  ctx.fillStyle = 'rgba(255,246,224,.29)';
  for (const x of [-104, -49, 6, 61]) {
    ctx.fillRect(x, -116, 46, 99);
    ctx.fillRect(x, -6, 46, 109);
  }
  ctx.filter = 'none';
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  const fade = ctx.createRadialGradient(128, 128, 32, 128, 128, 126);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.55, '#fff');
  fade.addColorStop(1, 'transparent');
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 256, 256);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function snowSurface() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const pixels = ctx.createImageData(size, size);
  let seed = 1946;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  // Fine, isotropic snow grains, rather than the long fibers of the maple floor.
  for (let i = 0; i < pixels.data.length; i += 4) {
    const v = Math.round(241 + random() * 14);
    pixels.data[i] = v;
    pixels.data[i + 1] = v;
    pixels.data[i + 2] = Math.min(255, v + 2);
    pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(38, 38);
  map.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ color: 0xeef6fb, map, roughness: 0.98 });
}

export function buildFloor(palette: Palette, snowy = false) {
  const group = new THREE.Group();
  group.name = snowy ? 'Snow-covered playroom floor' : 'Sunlit maple playroom floor';
  const material = snowy ? snowSurface() : palette.floor;
  const floor = mesh(new THREE.PlaneGeometry(6000, 6000), material);
  floor.castShadow = false;
  place(group, floor, 0, -0.08, 0).rotation.x = -Math.PI / 2;

  if (!snowy) {
    const light = new THREE.Mesh(
      new THREE.PlaneGeometry(650, 540),
      new THREE.MeshBasicMaterial({
        map: makeWindowLight(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.2,
        toneMapped: false,
      }),
    );
    place(group, light, -90, -0.045, -24).rotation.x = -Math.PI / 2;
  }
  return { group, surface: floor, map: material.map };
}
