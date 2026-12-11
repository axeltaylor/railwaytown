import { poseOnRoute, type Route } from './layout';

/** Axle samples define the rigid toy's center, direction and pitch, even across a ramp or lap seam. */
export function carPoseOnRoute(route: Route, travel: number, halfWheelbase: number) {
  const front = poseOnRoute(route, travel + halfWheelbase);
  const rear = poseOnRoute(route, travel - halfWheelbase);
  const dx = front.x - rear.x;
  const dz = front.z - rear.z;
  const run = Math.hypot(dx, dz);
  return {
    x: (front.x + rear.x) / 2,
    z: (front.z + rear.z) / 2,
    heading: run > 0 ? Math.atan2(dz, dx) : front.heading,
    elevation: (front.elevation + rear.elevation) / 2,
    pitch: Math.atan2(front.elevation - rear.elevation, run),
  };
}
