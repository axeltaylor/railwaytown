export const JOIN_GAP = 0.2;
const CONNECTOR_RADIUS = 5.2;
const CONNECTOR_CLEARANCE = 0.4;
export const CONNECTOR_CENTER = 8.3;
const CONNECTOR_NECK = 3.1;
export const HALF_WIDTH = 20;
export const END_LENGTH = 17;
export const PORTAL_HALF_WIDTH = 28;
export const HILL_DEPTH = 62;
export const HILL_PORTAL_DEPTH = 6;
export const HILL_HALF_DEPTH = (HILL_DEPTH + HILL_PORTAL_DEPTH) / 2;

export const TUNNEL_HALF_DEPTH = 32;
export const TUNNEL_HALF_WIDTH = 39;
export const TUNNEL_OPENING_HALF_WIDTH = 23;
export const CROSSING_HALF_WIDTH = 18;
export const CROSSING_ROAD_END = 60;
export const CROSSING_BUS_STOP = 46;

// Both contours use the same local datum: the exit pose of the earlier piece.
// A widened neck and larger head leave clearance around the inserted tongue.
export function connectorContour(entrance: boolean): [number, number][] {
  const clearance = entrance ? CONNECTOR_CLEARANCE : 0;
  const radius = CONNECTOR_RADIUS + clearance;
  const neck = CONNECTOR_NECK + clearance;
  const end = entrance ? JOIN_GAP : -JOIN_GAP;
  const angle = Math.PI - Math.asin(neck / radius);
  const contour: [number, number][] = [[end, -neck]];
  for (let step = 0; step <= 20; step++) {
    const t = angle * ((2 * step) / 20 - 1);
    contour.push([CONNECTOR_CENTER + radius * Math.cos(t), radius * Math.sin(t)]);
  }
  contour.push([end, neck]);
  return contour;
}
