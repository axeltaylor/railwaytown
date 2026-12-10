import { describe, expect, it } from 'vitest';
import { demoLayout } from './demo';
import { isLayout, routesOf } from './layout';
import { canPlaceScenery } from './placement';

describe('homepage Christmas village', () => {
  it('is a valid closed railway with exactly one giant tree and clear scenery footprints', () => {
    const town = demoLayout(true);
    expect(isLayout(town)).toBe(true);
    expect(town.engine).toBe('santa-sleigh');
    expect(demoLayout(false).engine).toBeUndefined();
    const routes = routesOf(town);
    expect(routes[0].closed).toBe(true);
    expect(town.segments.every((piece) => piece.variant === 'christmas')).toBe(true);
    expect(town.scenery.filter((prop) => prop.kind === 'christmas-tree')).toHaveLength(1);
    expect(town.scenery.filter((prop) => prop.kind === 'christmas-station')).toHaveLength(1);
    for (const [index, prop] of town.scenery.entries()) {
      expect(
        canPlaceScenery(
          routes,
          town.scenery.filter((_, i) => i !== index),
          prop,
        ),
        prop.kind,
      ).toBe(true);
    }
    expect(demoLayout(false).segments.every((piece) => piece.variant !== 'christmas')).toBe(true);
  });
});
