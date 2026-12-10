import { describe, expect, it } from 'vitest';
import { Box3, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { buildSantaSleigh } from '../art';
import type { Palette } from '../art';
import { DEER_COLLAR } from '../art/santa';
import {
  flightPose,
  gallopPose,
  animateSantaFlight,
  sleighAltitude,
  optimizeSantaFlight,
} from './santa-flight';
import { measureRoute, routesOf } from '../world/layout';
import { demoLayout } from '../world/demo';

const material = new MeshStandardMaterial();
const palette = new Proxy({}, { get: () => material }) as Palette;
const straight = measureRoute([{ kind: 'straight', variant: 'classic' }], {
  x: 0,
  z: 0,
  heading: 0,
});

describe('Santa’s flying sleigh', () => {
  it('extends beyond an open route without collapsing the team', () => {
    expect(flightPose(straight, -25).x).toBe(-25);
    expect(flightPose(straight, 170).x).toBe(170);
  });

  it('climbs smoothly to carry the whole sleigh over a tall tunnel', () => {
    const route = measureRoute(
      Array.from({ length: 4 }, () => ({ kind: 'straight', variant: 'classic' })),
      { x: 0, z: 0, heading: 0 },
    );
    const tunnel = new Box3(new Vector3(220, 0, -39), new Vector3(284, 83, 39));
    expect(sleighAltitude(route, 40, [tunnel])).toBe(26);
    expect(sleighAltitude(route, 140, [tunnel])).toBeGreaterThan(26);
    expect(sleighAltitude(route, 252, [tunnel])).toBeGreaterThanOrEqual(99);
    expect(sleighAltitude(route, 450, [tunnel])).toBe(26);
  });

  it('has distinct tucked and extended flight phases and a smooth periodic gait', () => {
    const tuck = gallopPose(0);
    const stretch = gallopPose(1 / 3);
    expect(stretch.foreHip - tuck.foreHip).toBeGreaterThan(0.9);
    expect(tuck.hindHip - stretch.hindHip).toBeGreaterThan(1);
    expect(tuck.foreKnee).toBeLessThan(stretch.foreKnee - 0.5);
    expect(stretch.lift).toBeGreaterThan(tuck.lift + 3);
    for (const key of Object.keys(tuck) as (keyof typeof tuck)[]) {
      expect(gallopPose(1)[key]).toBeCloseTo(tuck[key], 8);
      const before = (tuck[key] - gallopPose(-0.00001)[key]) / 0.00001;
      const after = (gallopPose(0.00001)[key] - tuck[key]) / 0.00001;
      expect(before).toBeCloseTo(after, 2);
    }
  });

  it('keeps the paws apart and the flexible reins connected through the leap', () => {
    const rig = buildSantaSleigh(palette);
    const engine = new Group();
    engine.add(rig);
    for (let sample = 0; sample <= 40; sample++) {
      animateSantaFlight(engine, rig, straight, 40 + sample * 0.8, []);
      rig.updateMatrixWorld(true);
      for (const side of [-1, 1]) {
        const deer = rig.getObjectByName('deer-' + side)!;
        for (let legSide = 0; legSide < 2; legSide++) {
          const fore = deer.getObjectByName('leg-' + legSide)!.getObjectByName('hoof')!;
          const hind = deer.getObjectByName('leg-' + (legSide + 2))!.getObjectByName('hoof')!;
          const center = () => new Vector3(0, 1.8, 0);
          expect(
            fore.localToWorld(center()).distanceTo(hind.localToWorld(center())),
          ).toBeGreaterThan(5.2);
        }
        const hand = rig.getObjectByName('santa-hand-' + side)!.getWorldPosition(new Vector3());
        const collar = deer.localToWorld(new Vector3(...DEER_COLLAR));
        const reins = rig.getObjectByName('reins-' + side)!;
        // The 1.1 mm overlap keeps the cylinder segments attached at both ends.
        expect(
          reins.children[0].localToWorld(new Vector3(0, -0.5, 0)).distanceTo(hand),
        ).toBeCloseTo(0.55, 4);
        expect(
          reins.children
            .at(-1)!
            .localToWorld(new Vector3(0, 0.5, 0))
            .distanceTo(collar),
        ).toBeCloseTo(0.55, 4);
      }
    }
  });

  it('combines rigid color regions without changing their appearance or print geometry', () => {
    const prototype = buildSantaSleigh(palette);
    const instance = prototype.clone();
    function count(group: Group) {
      let total = 0;
      group.traverse((part) => {
        if (part instanceof Mesh) total++;
      });
      return total;
    }
    const originalCount = count(prototype);
    const originalBounds = new Box3().setFromObject(prototype, true);
    const dispose = optimizeSantaFlight(instance);
    expect(count(instance)).toBeLessThan(originalCount * 0.65);
    expect(count(prototype)).toBe(originalCount);
    const bounds = new Box3().setFromObject(instance, true);
    bounds.min
      .toArray()
      .forEach((v, i) => expect(v).toBeCloseTo(originalBounds.min.toArray()[i], 3));
    bounds.max
      .toArray()
      .forEach((v, i) => expect(v).toBeCloseTo(originalBounds.max.toArray()[i], 3));
    expect(instance.getObjectByName('leg-0')!.getObjectByName('knee')).toBeDefined();
    expect(instance.getObjectByName('deer-head')!.children.length).toBeGreaterThan(0);
    expect(instance.getObjectByName('santa-head')!.children.length).toBeGreaterThan(0);
    expect(instance.getObjectByName('reins-1')!.children).toHaveLength(7);
    dispose();
  });

  it('gallops, glides and flexes the reins without moving the printable prototype', () => {
    const prototype = buildSantaSleigh(palette);
    const rig = prototype.clone();
    const engine = new Group();
    engine.add(rig);
    const route = routesOf(demoLayout(true))[0];
    const left = rig.getObjectByName('deer--1')!;
    const right = rig.getObjectByName('deer-1')!;
    const sleigh = rig.getObjectByName('sleigh')!;
    function snapshot() {
      return [
        ...left.position.toArray(),
        ...right.position.toArray(),
        ...sleigh.position.toArray(),
        left.getObjectByName('leg-0')!.rotation.z,
        right.getObjectByName('leg-0')!.rotation.z,
        left.getObjectByName('deer-head')!.rotation.z,
        sleigh.getObjectByName('santa-head')!.rotation.z,
        left.getObjectByName('deer-tail')!.rotation.z,
        left.getObjectByName('deer-ear-1')!.rotation.z,
        sleigh.getObjectByName('santa-arm-1')!.rotation.z,
        ...rig.getObjectByName('reins-1')!.children[0].position.toArray(),
      ];
    }
    animateSantaFlight(engine, rig, route, 0, []);
    const start = snapshot();
    animateSantaFlight(engine, rig, route, 6, []);
    expect(snapshot()).not.toEqual(start);
    expect(left.getObjectByName('leg-0')!.rotation.z).not.toBe(
      right.getObjectByName('leg-0')!.rotation.z,
    );
    expect(prototype.getObjectByName('deer--1')!.getObjectByName('leg-0')!.rotation.z).toBe(0);
    expect(prototype.getObjectByName('deer-head')!.rotation.z).toBe(0);
    expect(left.getObjectByName('deer-head')!.rotation.z).not.toBe(start[11]);
    animateSantaFlight(engine, rig, route, route.length, []);
    snapshot().forEach((value, i) => expect(value).toBeCloseTo(start[i], 5));
    animateSantaFlight(engine, rig, route, 25, [], true);
    for (const deer of [left, right]) {
      for (let i = 0; i < 4; i++) {
        expect(deer.getObjectByName('leg-' + i)!.rotation.z).toBe(0);
        expect(deer.getObjectByName('leg-' + i)!.getObjectByName('knee')!.rotation.z).toBe(0);
      }
      expect(deer.getObjectByName('deer-head')!.rotation.z).toBe(0);
      expect(deer.getObjectByName('deer-tail')!.rotation.z).toBe(0);
      expect(deer.getObjectByName('deer-ear-1')!.rotation.z).toBe(0);
      expect(deer.position.y).toBeGreaterThan(sleigh.position.y);
    }
    expect(sleigh.getObjectByName('santa-head')!.rotation.z).toBe(0);
    expect(sleigh.getObjectByName('santa-arm-1')!.rotation.z).toBe(0);
  });
});
