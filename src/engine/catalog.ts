import { Group, Mesh, type Material, type Texture } from 'three';
import {
  buildBus,
  buildCoach,
  buildCottage,
  buildChristmasStation,
  buildChristmasPresents,
  buildChristmasTree,
  buildCrossing,
  buildEngine,
  buildSantaSleigh,
  buildGingerbreadCottage,
  buildLoadedWagon,
  buildMilk,
  buildPasture,
  buildPond,
  buildStation,
  buildSnowman,
  buildTree,
  buildTunnel,
  buildWagon,
  buildWaterTower,
  createPalette,
} from '../art';
import { buildTrack, type Segment } from '../track';
import { buildTrainWagon } from '../art/trains';
import type { WagonColor, WagonKind } from '../world/train';

const toys = {
  engine: buildEngine,
  'santa-sleigh': buildSantaSleigh,
  coach: buildCoach,
  tree: buildTree,
  station: buildStation,
  pond: buildPond,
  pasture: buildPasture,
  'water-tower': buildWaterTower,
  cottage: buildCottage,
  'christmas-tree': buildChristmasTree,
  'christmas-presents': buildChristmasPresents,
  snowman: buildSnowman,
  'gingerbread-cottage': buildGingerbreadCottage,
  'christmas-station': buildChristmasStation,
  tunnel: buildTunnel,
  crossing: buildCrossing,
  bus: buildBus,
  wagon: buildWagon,
  'loaded-wagon': buildLoadedWagon,
  milk: buildMilk,
};
export type Toy = keyof typeof toys;
export type WagonRecipe = { wagon: WagonKind; color?: WagonColor; loaded?: boolean };
export type Recipe = Toy | Segment | WagonRecipe;

export function recipeKey(recipe: Recipe) {
  if (typeof recipe === 'string') return recipe;
  if ('wagon' in recipe)
    return [recipe.wagon, recipe.color ?? 'natural', recipe.loaded ? 'loaded' : 'empty'].join('/');
  return recipe.variant + '/' + (recipe.feature === 'crossing' ? 'crossing' : recipe.kind);
}

/** One local model supplies the playfield, toy box thumbnail and print export. */
export function createCatalog() {
  const palette = createPalette();
  const prototypes = new Map<string, Group>();

  function model(recipe: Recipe): Group {
    const key = recipeKey(recipe);
    let item = prototypes.get(key);
    if (!item) {
      item =
        typeof recipe === 'string'
          ? toys[recipe](palette)
          : 'wagon' in recipe
            ? buildTrainWagon(palette, recipe.wagon, recipe.color, recipe.loaded)
            : recipe.feature === 'crossing'
              ? buildCrossing(palette, recipe.variant)
              : buildTrack(recipe.kind, recipe.variant, palette);
      prototypes.set(key, item);
    }
    return item;
  }

  return {
    palette,
    model,
    instance: (recipe: Recipe) => model(recipe).clone(),
    dispose() {
      const geometries = new Set<Mesh['geometry']>();
      for (const root of prototypes.values())
        root.traverse((node) => {
          if (node instanceof Mesh) geometries.add(node.geometry);
        });
      geometries.forEach((geometry) => geometry.dispose());
      const textures = new Set<Texture>();
      for (const mat of Object.values(palette)) {
        if (mat.map) textures.add(mat.map);
        (mat as Material).dispose();
      }
      textures.forEach((texture) => texture.dispose());
    },
  };
}
export type Catalog = ReturnType<typeof createCatalog>;
