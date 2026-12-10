import { describe, expect, it } from 'vitest';
import { Raycaster, Vector3 } from 'three';
import { transformPose } from '../track/path';
import { measureRoute, poseOnRoute, routesOf } from '../world/layout';
import { demoLayout } from '../world/demo';
import { buildDemoSnow } from './snow';

describe('homepage snowdrifts', () => {
  // Exhaustive raycasts against the dense snow mesh can exceed 5 seconds on CI.
  it(
    'covers the floor and track sides, leaving both running grooves clear',
    { timeout: 30_000 },
    () => {
      const routes = routesOf(demoLayout(true));
      const snow = buildDemoSnow(routes, []);
      snow.group.updateMatrixWorld(true);
      const route = routes[0];
      function height(distance: number, lateral: number) {
        const point = transformPose(poseOnRoute(route, distance), { x: 0, z: lateral, heading: 0 });
        const ray = new Raycaster(new Vector3(point.x, 100, point.z), new Vector3(0, -1, 0));
        return ray.intersectObject(snow.group, true)[0]?.point.y ?? -Infinity;
      }
      for (let d = 0; d < route.length; d += 5) {
        for (const side of [-1, 1]) {
          expect(height(d, side * 11.5)).toBeLessThan(6.8);
          expect(height(d, side * 18.4)).toBeGreaterThan(11);
          expect(height(d, side * 24.5)).toBeGreaterThan(8);
        }
        expect(height(d, 0)).toBeGreaterThan(10);
        expect(height(d, 0)).toBeLessThan(10.6);
      }
      const ground = snow.group.getObjectByName('Snowdrifts across the village')!;
      const hills = [60, 80, 100, 120, 140].map((z) => {
        const ray = new Raycaster(new Vector3(250, 100, z), new Vector3(0, -1, 0));
        return ray.intersectObject(ground, true)[0]?.point.y ?? 0;
      });
      expect(Math.max(...hills)).toBeGreaterThan(4);
      snow.dispose();
    },
  );
  it('leaves special track clear while snow follows ordinary tracks in editable towns', () => {
    const route = measureRoute(
      [
        { kind: 'straight', variant: 'christmas' },
        { kind: 'straight', variant: 'christmas', feature: 'crossing' },
        { kind: 'ramp-up', variant: 'christmas' },
        { kind: 'viaduct', variant: 'christmas' },
        { kind: 'ramp-down', variant: 'christmas' },
        { kind: 'straight', variant: 'christmas' },
      ],
      { x: -190, z: 0, heading: 0 },
    );
    const snow = buildDemoSnow([route], []);
    snow.group.updateMatrixWorld(true);
    const heights = route.spans.map((span) => {
      const point = poseOnRoute(route, (span.offset + span.end) / 2);
      const ray = new Raycaster(new Vector3(point.x, 150, point.z), new Vector3(0, -1, 0));
      return ray.intersectObject(snow.group, true)[0]?.point.y ?? -Infinity;
    });
    expect(heights[0]).toBeGreaterThan(10);
    expect(heights[5]).toBeGreaterThan(10);
    for (const result of heights.slice(1, 5)) expect(result).toBeLessThan(1);
    snow.dispose();
  });
});
