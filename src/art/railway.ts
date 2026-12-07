import { Group, Shape } from 'three';
import {
  CROSSING_HALF_WIDTH,
  CROSSING_ROAD_END,
  TUNNEL_HALF_DEPTH,
  TUNNEL_HALF_WIDTH,
  TUNNEL_OPENING_HALF_WIDTH,
} from '../track/dimensions';
import { buildTrack, TRACK_HEIGHT } from '../track/mesh';
import { trackLength, type Variant } from '../track/path';
import { block, place, profiled } from './geometry';
import type { Palette } from './materials';

function arch(width: number, opening: number, top: number, spring: number, apex: number) {
  const shape = new Shape();
  shape.moveTo(-width, 1);
  shape.lineTo(-width, 41);
  shape.bezierCurveTo(-width, top, -width * 0.57, top, 0, top);
  shape.bezierCurveTo(width * 0.57, top, width, top, width, 41);
  shape.lineTo(width, 1);
  shape.lineTo(opening, 1);
  shape.lineTo(opening, spring);
  shape.bezierCurveTo(opening, apex, opening * 0.56, apex, 0, apex);
  shape.bezierCurveTo(-opening * 0.56, apex, -opening, apex, -opening, spring);
  shape.lineTo(-opening, 1);
  shape.closePath();
  return shape;
}

export function buildTunnel(palette: Palette) {
  const group = new Group();
  group.name = 'Tunnel';
  const portal = arch(TUNNEL_HALF_WIDTH - 1, TUNNEL_OPENING_HALF_WIDTH + 1, 77, 52, 65);
  const hill = arch(TUNNEL_HALF_WIDTH - 2.5, TUNNEL_OPENING_HALF_WIDTH + 3, 82, 54, 68);
  place(group, profiled(hill, 2 * TUNNEL_HALF_DEPTH - 8, 1, palette.leaf), 0, 0, 0).rotation.y =
    Math.PI / 2;
  for (const side of [-1, 1]) {
    place(
      group,
      profiled(portal, 10, 1, palette.lightWood),
      side * (TUNNEL_HALF_DEPTH - 5),
      0,
      0,
    ).rotation.y = Math.PI / 2;
  }
  return group;
}

export function roadHeight(offset: number) {
  const distance = Math.abs(offset);
  if (distance <= 20) return TRACK_HEIGHT;
  return Math.max(
    0,
    ((TRACK_HEIGHT - 0.6) * (CROSSING_ROAD_END - distance)) / (CROSSING_ROAD_END - 20),
  );
}

export function buildCrossing(palette: Palette, variant: Variant = 'classic') {
  const group = new Group();
  group.name = 'Road crossing';
  group.add(buildTrack('straight', variant, palette));
  const middle = trackLength('straight') / 2;
  const ramp = new Shape();
  ramp.moveTo(18.5, 0);
  ramp.lineTo(CROSSING_ROAD_END, 0);
  ramp.lineTo(CROSSING_ROAD_END, 0.7);
  ramp.lineTo(20, roadHeight(20) - 0.6);
  ramp.lineTo(18.5, roadHeight(20) - 0.6);
  ramp.closePath();
  for (const side of [-1, 1]) {
    place(
      group,
      profiled(ramp, 2 * CROSSING_HALF_WIDTH, 0, palette.road),
      middle,
      0,
      0,
    ).rotation.y = (-side * Math.PI) / 2;
    const hingeX = middle + side * (CROSSING_HALF_WIDTH - 3.5);
    const gateZ = side * 33.25;
    const post = place(group, block(5.5, 12.5, 5.5, 1.1, palette.lightWood), hingeX, 10.8, gateZ);
    post.userData.crossingGate = true;
    const gate = place(group, new Group(), hingeX, 15.4, gateZ);
    gate.userData.crossingGate = true;
    gate.name = side === 1 ? 'near gate' : 'far gate';
    place(gate, block(28, 3.8, 3.3, 0.75, palette.red), -side * 12.8, 0, 0);
    for (const x of [6.8, 15.1, 23.3]) {
      place(gate, block(3, 3.45, 3.65, 0.48, palette.snow), -side * x, 0, 0);
    }
  }
  return group;
}
