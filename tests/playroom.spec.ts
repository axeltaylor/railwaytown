import { expect, type Page } from '@playwright/test';
import { test } from './classic-fixture';
import { starterLayout } from '../src/world/layout';
import { enterTown, reloadTown } from './start-town';

const storageKey = 'railwaytown.playroom.v1';
type Saved = {
  current: {
    segments: { kind: string; variant: string }[];
    tracks?: {
      start: { x: number; z: number; heading: number };
      segments: { kind: string; variant: string }[];
    }[];
    scenery: { kind: string; x: number; z: number; heading?: number }[];
  };
  past: unknown[];
};

async function saved(page: Page): Promise<Saved | null> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), storageKey);
}

async function start(page: Page) {
  await page.goto('/');
  await enterTown(page);
  await expect(page.locator('#railway-canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Track pieces' })).toBeVisible();
}

test('renders the playroom and usable toy thumbnails', async ({ page }, testInfo) => {
  await start(page);
  await expect(page).toHaveTitle('Railway Town · Wooden railway playroom');
  await expect(
    page.getByRole('main', { name: 'Railway Town wooden railway playroom' }),
  ).toBeVisible();
  const canvas = page.locator('#railway-canvas');
  const bounds = await canvas.boundingBox();
  const viewport = page.viewportSize()!;
  expect(bounds?.width).toBeGreaterThan(viewport.width * 0.9);
  expect(bounds?.height).toBeGreaterThan(viewport.height * 0.9);
  for (const name of ['Track pieces', 'Scenery', 'Train']) {
    const control = page.getByRole('button', { name, exact: true });
    await expect(control).toBeVisible();
    await expect(control.locator('img')).toHaveJSProperty('complete', true);
    expect(
      await control.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth),
    ).toBeGreaterThan(0);
    const box = await control.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  }
  expect(
    await canvas.evaluate(
      (el: HTMLCanvasElement) => !!(el.getContext('webgl2') || el.getContext('webgl')),
    ),
  ).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('playroom.png') });
});

test('shows toolbar icon labels on hover, keyboard focus, or tap', async ({
  page,
  hasTouch,
}, testInfo) => {
  await start(page);
  const toolbar = page.getByRole('group', { name: 'Playroom controls' });
  const controls = toolbar.getByRole('button');
  await expect(controls).toHaveCount(6);
  for (const control of await controls.all()) {
    await expect(control.locator('img')).toHaveJSProperty('complete', true);
    await expect(control.locator('img')).toHaveJSProperty('naturalWidth', 32);
    await expect(control.locator('.toy-toolbar-label')).toBeHidden();
    const bounds = (await control.boundingBox())!;
    expect(bounds.width).toBeGreaterThanOrEqual(44);
    expect(bounds.height).toBeGreaterThanOrEqual(44);
  }

  const menu = (await toolbar.getByRole('button', { name: 'Main menu' }).boundingBox())!;
  const undo = (await toolbar.getByRole('button', { name: 'Undo last action' }).boundingBox())!;
  const loop = (await toolbar.getByRole('button', { name: 'Close the loop' }).boundingBox())!;
  const menuGap = undo.x - (menu.x + menu.width);
  const editGap = loop.x - (undo.x + undo.width);
  expect(editGap).toBeGreaterThanOrEqual(0);
  expect(menuGap).toBeGreaterThanOrEqual(editGap + 12);

  const above = toolbar.getByRole('button', { name: 'From above' });
  const label = above.getByText('From above');
  if (hasTouch) {
    await above.tap();
    await expect(above).toHaveAttribute('aria-pressed', 'true');
    await expect(label).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('toolbar-label.png') });
    await expect(label).toBeHidden();
  } else {
    await above.hover();
    await expect(label).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('toolbar-label.png') });
    await page.keyboard.press('Escape');
    await expect(label).toBeHidden();
    await page.mouse.move(400, 200);
    const showTown = toolbar.getByRole('button', { name: 'Show my town' });
    await showTown.focus();
    await page.keyboard.press('Tab');
    await expect(above).toBeFocused();
    await expect(label).toBeVisible();
    await page.keyboard.press('Space');
    await expect(above).toHaveAttribute('aria-pressed', 'true');
  }
});

test('closes the starter loop, undoes it, and persists the result', async ({ page }) => {
  await start(page);
  const plus = page.getByRole('button', { name: 'Add track piece at start' });
  await expect(plus).toBeVisible();
  await plus.click();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
  await page.getByRole('button', { name: 'Curve left', exact: true }).click();
  await expect.poll(async () => (await saved(page))?.current.segments.length).toBe(6);
  expect((await saved(page))!.current.segments.at(0)?.kind).toBe('left');
  await expect(page.getByRole('button', { name: /Add track piece/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  await expect.poll(async () => (await saved(page))?.current.segments.length).toBe(5);
  await reloadTown(page);
  await expect(page.getByRole('button', { name: /Add track piece/ })).toHaveCount(2);
  expect((await saved(page))!.current.segments).toHaveLength(5);
});

test('migrates a save and its undo history from before the rename', async ({ page }) => {
  const previous = {
    version: 1,
    start: { x: -70, z: 0, heading: 0 },
    segments: [{ kind: 'straight', variant: 'classic' }],
    scenery: [],
  };
  const current = { ...previous, segments: [{ kind: 'straight', variant: 'winter' }] };
  const legacySave = { current, past: [previous] };
  await page.addInitScript((save) => {
    localStorage.setItem('tinytrain.playroom.v1', JSON.stringify(save));
  }, legacySave);

  await start(page);
  expect(await saved(page)).toEqual(legacySave);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect(await saved(page)).toEqual({ current: previous, past: [] });

  await reloadTown(page);
  await expect(page.getByRole('button', { name: 'Track pieces' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo last action' })).toBeDisabled();
  expect(await saved(page)).toEqual({ current: previous, past: [] });
});

test('previews the missing curve, cancels it, then builds and undoes the loop', async ({
  page,
}) => {
  await start(page);
  const helper = page.getByRole('button', { name: 'Close the loop' });
  const build = page.getByRole('button', { name: 'Build loop' });
  await page.getByRole('button', { name: 'Track pieces' }).click();
  await page.getByRole('button', { name: /^Build style/ }).click();
  await page.getByRole('button', { name: 'Meadow', exact: true }).click();
  await helper.click();
  await expect(page.getByText('1 piece to close the loop')).toBeVisible();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
  await page.getByRole('button', { name: 'Cancel loop' }).click();
  await expect(build).toBeHidden();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });

  await helper.click();
  await build.click();
  await expect(helper).toBeHidden();
  const completed = (await saved(page))!;
  expect(completed.current.segments.at(-1)).toEqual({ kind: 'left', variant: 'meadow' });
  expect(completed.past).toHaveLength(1);
  await reloadTown(page);
  await expect(page.getByRole('button', { name: 'Track pieces' })).toBeVisible();
  await expect(helper).toBeHidden();
  await page.getByRole('button', { name: 'Undo last action' }).click();
  await expect(helper).toBeVisible();
  await expect(page.getByRole('button', { name: /Add track piece/ })).toHaveCount(2);
});

test('previews a downhill bend and closes a loop from a raised end', async ({ page }, testInfo) => {
  const layout = {
    version: 1,
    start: { x: 0, z: 0, heading: 0 },
    segments: [
      { kind: 'left-up', variant: 'classic' },
      { kind: 'left-raised', variant: 'classic' },
    ],
    scenery: [],
  };
  await page.addInitScript(
    ({ key, layout }) => {
      if (!localStorage.getItem(key)) {
        localStorage.setItem(key, JSON.stringify({ current: layout, past: [] }));
      }
    },
    { key: storageKey, layout },
  );
  await start(page);
  const helper = page.getByRole('button', { name: 'Close the loop' });
  await helper.click();
  await expect(page.getByText('2 pieces to close the loop')).toBeVisible();
  expect(await saved(page)).toEqual({ current: layout, past: [] });
  await page.screenshot({ path: testInfo.outputPath('raised-loop-preview.png') });

  await page.getByRole('button', { name: 'Build loop' }).click();
  await expect(helper).toBeHidden();
  await expect(page.getByRole('button', { name: /Add track piece/ })).toHaveCount(0);
  const completed = (await saved(page))!;
  expect(completed.current.segments.map(({ kind }) => kind)).toEqual([
    'left-up',
    'left-raised',
    'left-down',
    'left',
  ]);
  expect(completed.past).toEqual([layout]);

  await reloadTown(page);
  await expect(helper).toBeHidden();
  expect(await saved(page)).toEqual(completed);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  await expect(helper).toBeVisible();
  expect(await saved(page)).toEqual({ current: layout, past: [] });
});

test('keeps the railway intact when the loop helper cannot get past a station', async ({
  page,
}) => {
  const layout = {
    version: 1,
    start: { x: -70, z: 0, heading: 0 },
    segments: [{ kind: 'straight', variant: 'classic' }],
    scenery: [{ kind: 'station', x: 118, z: 0 }],
  };
  await page.addInitScript(
    ({ key, layout }) => localStorage.setItem(key, JSON.stringify({ current: layout, past: [] })),
    { key: storageKey, layout },
  );
  await start(page);
  const helper = page.getByRole('button', { name: 'Close the loop' });
  await helper.click();
  await expect(page.getByText('No loop found. Try changing an end piece.')).toBeVisible();
  await expect(helper).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Build loop' })).toBeHidden();
  expect(await saved(page)).toEqual({ current: layout, past: [] });
});

test('closes a selected second railway with one undo step', async ({ page }, testInfo) => {
  const single = [{ kind: 'straight', variant: 'winter' }];
  const layout = {
    version: 1,
    start: { x: 700, z: 0, heading: 0 },
    segments: single,
    tracks: [{ start: { x: -70, z: 0, heading: 0 }, segments: single }],
    scenery: [],
  };
  await page.addInitScript(
    ({ key, layout }) => {
      localStorage.setItem(key, JSON.stringify({ current: layout, past: [] }));
    },
    { key: storageKey, layout },
  );
  await start(page);
  await page.getByRole('button', { name: 'Add track piece at route 2 end' }).click();
  await page.getByRole('button', { name: 'Close the loop' }).click();
  await expect(page.getByText('5 pieces to close the loop')).toBeVisible();
  expect((await saved(page))?.current).toEqual(layout);
  await page.screenshot({ path: testInfo.outputPath('loop-preview.png') });
  await page.getByRole('button', { name: 'Build loop' }).click();
  const result = (await saved(page))!;
  expect(result.current.segments).toEqual(single);
  expect(result.current.tracks![0].segments).toHaveLength(6);
  expect(result.past).toEqual([layout]);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect((await saved(page))?.current).toEqual(layout);
});

test('offers both caps on a single piece and extends the tapped cap', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify({
          current: {
            version: 1,
            start: { x: -70, z: 0, heading: 0 },
            segments: [{ kind: 'straight', variant: 'winter' }],
            scenery: [],
          },
          past: [],
        }),
      ),
    storageKey,
  );
  await reloadTown(page);
  const startCap = page.getByRole('button', { name: 'Add track piece at start' });
  const endCap = page.getByRole('button', { name: 'Add track piece at end' });
  await expect(startCap).toBeVisible();
  await expect(endCap).toBeVisible();
  await page.getByRole('button', { name: 'Track pieces' }).click();
  const buildStyle = page.getByRole('button', { name: /^Build style/ });
  const straight = page.getByRole('button', { name: 'Straight', exact: true });
  const classicPhoto = await straight.locator('img').getAttribute('src');
  await buildStyle.click();
  await page.getByRole('button', { name: 'Alpine', exact: true }).click();
  await expect(buildStyle).toBeFocused();
  await expect(straight.locator('img')).not.toHaveAttribute('src', classicPhoto!);
  expect((await saved(page))?.past).toHaveLength(0);
  await page.keyboard.press('Escape');
  if (isMobile) {
    await startCap.tap();
    expect((await saved(page))!.current.segments).toHaveLength(1);
  } else await startCap.click();
  await expect(straight.locator('img')).not.toHaveAttribute('src', classicPhoto!);
  await page.getByRole('button', { name: 'Curve right', exact: true }).click();
  await expect
    .poll(async () => (await saved(page))?.current.segments.map((s) => s.variant))
    .toEqual(['alpine', 'winter']);
  await reloadTown(page);
  await endCap.click();
  await page.getByRole('button', { name: 'Straight', exact: true }).click();
  await expect
    .poll(async () => (await saved(page))?.current.segments.map((s) => s.variant))
    .toEqual(['alpine', 'winter', 'classic']);
});

test('magnetically joins a tray track and controls the train', async ({
  page,
  isMobile,
}, testInfo) => {
  await start(page);
  const cap = (await page.getByRole('button', { name: 'Add track piece at end' }).boundingBox())!;
  await page.getByRole('button', { name: 'Track pieces' }).click();
  await page.getByRole('button', { name: 'Straight', exact: true }).click();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
  const x = cap.x + cap.width / 2 + 5;
  const y = cap.y + cap.height / 2 + 3;
  async function aimAt(x: number, y: number) {
    if (isMobile) await page.touchscreen.tap(x, y);
    else await page.mouse.move(x, y);
  }
  await aimAt(x, y);
  await expect(page.getByRole('navigation', { name: 'Toy tools' })).toBeHidden();
  const target = page.locator('.toy-plus.is-snap');
  await expect(target).toHaveAttribute('aria-label', 'Add track piece at end');
  await page.screenshot({ path: testInfo.outputPath('magnetic-preview.png') });
  const viewport = page.viewportSize()!;
  await aimAt(viewport.width * 0.6, viewport.height * 0.15);
  await expect(target).toHaveCount(0);
  await aimAt(x, y);
  await expect(target).toHaveCount(1);
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
  if (isMobile) await page.getByRole('button', { name: 'Place track' }).tap();
  else await page.mouse.click(x, y);
  await expect.poll(async () => (await saved(page))?.current.segments.length).toBe(6);
  expect((await saved(page))!.current.segments.at(-1)?.kind).toBe('straight');
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  const play = page.getByRole('button', { name: 'Play train' });
  const pause = page.getByRole('button', { name: 'Pause train' });
  if (await play.isVisible()) {
    await play.click();
    await expect(pause).toBeVisible();
    await pause.click();
    await expect(play).toBeVisible();
  } else {
    await expect(pause).toBeVisible();
    await pause.click();
    await expect(play).toBeVisible();
    await play.click();
    await expect(pause).toBeVisible();
  }
});

test('places scenery, selects it, and downloads a real STL', async ({ page }) => {
  await start(page);
  const canvas = page.locator('#railway-canvas');
  const bounds = (await canvas.boundingBox())!;
  const candidates = [
    [0.8, 0.3],
    [0.2, 0.3],
    [0.8, 0.5],
    [0.2, 0.5],
    [0.62, 0.43],
  ];
  let point = { x: 0, y: 0 };
  await page.getByRole('button', { name: 'Scenery', exact: true }).click();
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  for (const [x, y] of candidates) {
    point = { x: bounds.width * x, y: bounds.height * y };
    await canvas.click({ position: point });
    if ((await saved(page))?.current.scenery.length === 4) break;
  }
  expect((await saved(page))?.current.scenery.length).toBe(4);
  await canvas.click({ position: point });
  await page.getByRole('button', { name: 'Piece options' }).click();
  await page.getByRole('button', { name: '3D print', exact: true }).click();
  const downloadButton = page.getByRole('button', { name: 'Download STL' });
  await expect(downloadButton).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
  expect(download.suggestedFilename()).toMatch(/\.stl$/i);
  const stream = await download.createReadStream();
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) chunks.push(new Uint8Array(chunk));
  const bytes = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  expect(bytes.length).toBeGreaterThan(84);
  expect(new TextDecoder().decode(bytes.subarray(0, 80))).toMatch(/^railwaytown \| millimeters/);
  // Binary STL has an 80-byte header, triangle count, and 50 bytes per triangle.
  const triangles = new DataView(bytes.buffer).getUint32(80, true);
  expect(triangles).toBeGreaterThan(0);
  expect(bytes.length).toBe(84 + triangles * 50);
});

test('previews scenery before placement and can cancel without saving', async ({
  page,
  isMobile,
}, testInfo) => {
  await start(page);
  const canvas = page.locator('#railway-canvas');
  const box = (await canvas.boundingBox())!;
  const place = page.getByRole('button', { name: 'Place station' });
  const point = {
    x: Math.round(box.width * 0.36),
    y: Math.round(box.height * (isMobile ? 0.29 : 0.5)),
  };
  async function choose() {
    await page.getByRole('button', { name: 'Scenery', exact: true }).click();
    await page.getByRole('button', { name: 'Station', exact: true }).click();
    await expect(place).toBeVisible();
    if (isMobile) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.move(point.x, point.y);
    await expect(place).toBeEnabled();
  }
  await choose();
  await expect(page.getByRole('button', { name: /Add track piece/ })).toHaveCount(0);
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
  await page.screenshot({ path: testInfo.outputPath('station-preview.png') });
  await page.getByRole('button', { name: 'Cancel placement' }).click();
  await expect(place).toBeHidden();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });

  await choose();
  if (isMobile) await place.tap();
  else await page.mouse.click(point.x, point.y);
  await expect(place).toBeHidden();
  const layout = (await saved(page))!;
  expect(layout.current.scenery.at(-1)?.kind).toBe('station');
  expect(layout.past).toHaveLength(1);
  await page.getByRole('button', { name: 'Scenery', exact: true }).click();
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  if (isMobile) await page.touchscreen.tap(point.x, point.y);
  else await page.mouse.move(point.x, point.y);
  await expect(page.getByRole('button', { name: 'Place tree' })).toBeDisabled();
  await page.keyboard.press('Escape');
  expect(await saved(page)).toEqual(layout);
});

test('styles and exports a track, then removes the end to reopen the loop', async ({
  page,
}, testInfo) => {
  await start(page);
  const plus = page.getByRole('button', { name: 'Add track piece at end' });
  await plus.click();
  await page.getByRole('button', { name: 'Curve left', exact: true }).click();
  await expect(plus).toBeHidden();

  const canvas = page.locator('#railway-canvas');
  await canvas.focus();
  for (let i = 0; i < 6; i++) await canvas.press(']');
  const remove = page.getByRole('button', { name: 'Remove track' });
  const dock = page.getByRole('navigation', { name: 'Toy tools' });
  const dockPosition = (await dock.boundingBox())!;
  await expect(remove).toBeEnabled();
  await expect(dock).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo last action' })).toBeVisible();
  await page.getByRole('button', { name: /^Style · / }).click();
  const styles = page.getByRole('group', { name: 'Choose a style' });
  const classic = styles.getByRole('button', { name: 'Classic' });
  const alpine = styles.getByRole('button', { name: 'Alpine' });
  await expect(classic).toBeFocused();
  await expect(remove).toBeEnabled();
  await expect(styles.getByRole('button')).toHaveCount(5);
  await styles.evaluate(async (el) => {
    await Promise.all(el.getAnimations({ subtree: true }).map((animation) => animation.finished));
  });
  expect((await classic.boundingBox())!.y).toBeGreaterThan((await alpine.boundingBox())!.y);
  const openDockPosition = (await dock.boundingBox())!;
  expect(openDockPosition.x).toBeCloseTo(dockPosition.x, 1);
  expect(openDockPosition.y).toBeCloseTo(dockPosition.y, 1);
  await page.screenshot({ path: testInfo.outputPath('selection-style-fan.png') });
  await page.getByRole('button', { name: 'Alpine', exact: true }).click();
  await expect
    .poll(async () => (await saved(page))?.current.segments.at(-1)?.variant)
    .toBe('alpine');
  await expect(page.getByRole('button', { name: 'Alpine', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /^Style · / })).toBeFocused();

  await page.getByRole('button', { name: 'Piece options' }).click();
  await page.getByRole('button', { name: '3D print', exact: true }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download STL' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('railwaytown-alpine-left-mm.stl');
  const stream = await download.createReadStream();
  let length = 0;
  for await (const chunk of stream) length += chunk.length;
  expect(length).toBeGreaterThan(84);

  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('button', { name: '3D print' })).toBeFocused();
  await remove.click();
  await expect.poll(async () => (await saved(page))?.current.segments.length).toBe(5);
  await expect(plus).toBeVisible();
  await page.getByRole('button', { name: 'Undo last action' }).click();
  await expect(plus).toBeHidden();
});

test('removes scenery with Undo and keeps the trash button visible for middle track', async ({
  page,
}) => {
  await start(page);
  const initial = await saved(page);
  const canvas = page.locator('#railway-canvas');
  await canvas.press(']');
  await canvas.press(']');
  const blocked = page.getByRole('button', { name: 'Remove track' });
  await expect(blocked).toBeVisible();
  await expect(blocked).toBeDisabled();
  await expect(blocked).toHaveAccessibleDescription(
    'Choose a piece at either end of the line to remove it.',
  );
  expect(await saved(page)).toEqual(initial);
  for (let i = 0; i < 4; i++) await canvas.press(']');
  await expect(page.getByText('Station', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove piece' }).click();
  const removed = (await saved(page))!;
  expect(removed.current.scenery.some(({ kind }) => kind === 'station')).toBe(false);
  expect(removed.past).toHaveLength(1);
  await reloadTown(page);
  expect(await saved(page)).toEqual(removed);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect(await saved(page)).toEqual(initial);
});

test('places a separate railway beside a finished loop, rotates it, and extends it after reload', async ({
  page,
  isMobile,
}, testInfo) => {
  await start(page);
  await page.getByRole('button', { name: 'Add track piece at end' }).click();
  await page.getByRole('button', { name: 'Curve left', exact: true }).click();
  const loop = await saved(page);
  await page.getByRole('button', { name: 'Track pieces' }).click();
  await page.getByRole('button', { name: 'Straight', exact: true }).click();
  const canvas = page.locator('#railway-canvas');
  await expect(canvas).toBeFocused();
  await page.getByRole('button', { name: 'Rotate track' }).click();
  const box = (await canvas.boundingBox())!;
  // Open floor behind the starter town.
  const x = box.width * 0.53,
    y = box.height * 0.15;
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y);
  const place = page.getByRole('button', { name: 'Place track' });
  await expect(place).toBeEnabled();
  expect(await saved(page)).toEqual(loop);
  if (isMobile) await place.tap();
  else await page.mouse.click(x, y);
  const layout = (await saved(page))!;
  expect(layout.current.tracks).toHaveLength(1);
  expect(layout.current.tracks![0].start.heading).toBeCloseTo(Math.PI / 4);
  expect(layout.current.tracks![0].segments).toEqual([{ kind: 'straight', variant: 'classic' }]);

  await canvas.press(']');
  await expect(page.getByRole('button', { name: /Rotate/ })).toHaveCount(0);
  for (let i = 0; i < 6; i++) await canvas.press(']');
  const turn = page.getByRole('button', { name: 'Rotate straight' });
  await expect(turn).toBeVisible();
  await expect(turn).toHaveText('Turn');
  await page.screenshot({ path: testInfo.outputPath('turn-standalone-track.png') });
  if (isMobile) await turn.tap();
  else await turn.click();
  const turned = (await saved(page))!;
  expect(turned.current.tracks![0].start.heading).toBeCloseTo(Math.PI / 2);
  expect(turned.past).toEqual([...layout.past, layout.current]);
  await reloadTown(page);
  expect(await saved(page)).toEqual(turned);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect(await saved(page)).toEqual(layout);

  const cap = page.getByRole('button', {
    name: isMobile ? 'Add track piece at route 2 end' : 'Add track piece at route 2 start',
  });
  await cap.click();
  await page.getByRole('button', { name: 'Straight', exact: true }).click();
  expect((await saved(page))?.current.tracks![0].segments).toHaveLength(2);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect((await saved(page))?.current).toEqual(layout.current);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect((await saved(page))?.current).toEqual(loop?.current);
});

test('turns scenery before placement and turns it again after selection', async ({
  page,
  isMobile,
}, testInfo) => {
  await start(page);
  await page.getByRole('button', { name: 'Scenery', exact: true }).click();
  await page.getByRole('button', { name: 'Duck pond', exact: true }).click();
  const canvas = page.locator('#railway-canvas');
  const { width, height } = page.viewportSize()!;
  const x = width * 0.53;
  const y = height * 0.15;
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y);
  const placement = page.getByRole('group', { name: 'Scenery placement' });
  const turnGhost = placement.getByRole('button', { name: 'Rotate duck pond' });
  const place = placement.getByRole('button', { name: 'Place duck pond' });
  await expect(place).toBeEnabled();
  if (isMobile) await turnGhost.tap();
  else await canvas.press('r');
  await expect(place).toBeEnabled();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
  await place.click();
  const placed = (await saved(page))!;
  const pond = placed.current.scenery.at(-1)!;
  expect(pond).toMatchObject({ kind: 'pond', heading: Math.PI / 4 });
  expect(placed.past).toEqual([starterLayout()]);

  for (let i = 0; i < 9; i++) await canvas.press(']');
  const turn = page
    .getByRole('group', { name: 'Selected piece actions' })
    .getByRole('button', { name: 'Rotate duck pond' });
  await expect(turn).toHaveText('Turn');
  if (isMobile) await turn.tap();
  else await turn.click();
  const turned = (await saved(page))!;
  expect(turned.current.scenery.at(-1)).toEqual({ ...pond, heading: Math.PI / 2 });
  await page.screenshot({ path: testInfo.outputPath('turn-duck-pond.png') });

  await reloadTown(page);
  expect(await saved(page)).toEqual(turned);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  expect(await saved(page)).toEqual(placed);
});

test('finds distant railways and switches viewing angle without editing the town', async ({
  page,
}) => {
  const segments = [{ kind: 'straight', variant: 'classic' }];
  const layout = {
    version: 1,
    start: { x: -380, z: 90, heading: Math.PI / 3 },
    segments,
    tracks: [{ start: { x: 1500, z: -310, heading: Math.PI / 2 }, segments }],
    scenery: [{ kind: 'station', x: -500, z: -320 }],
  };
  await page.addInitScript(
    ({ key, layout }) => localStorage.setItem(key, JSON.stringify({ current: layout, past: [] })),
    { key: storageKey, layout },
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const remote = page.getByRole('button', { name: 'Add track piece at route 2 end' });
  // Reopening a large saved railway automatically fits both lines.
  await expect(remote).toBeVisible();
  await page.locator('#railway-canvas').focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Show my town' }).click();
  await expect(page.getByRole('button', { name: /Add track piece/ })).toHaveCount(4);
  const previous = (await remote.boundingBox())!;
  const above = page.getByRole('button', { name: 'From above' });
  await above.click();
  await expect(above).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Show my town' }).click();
  await expect(remote).toBeVisible();
  await expect
    .poll(async () => {
      const current = await remote.boundingBox();
      return current ? Math.hypot(current.x - previous.x, current.y - previous.y) : 0;
    })
    .toBeGreaterThan(3);
  await above.click();
  await expect(above).toHaveAttribute('aria-pressed', 'false');
  expect(await saved(page)).toEqual({ current: layout, past: [] });
});

test('follows the moving train until the child drags the table', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Train', exact: true }).click();
  const follow = page.getByRole('button', { name: 'Follow train' });
  const cap = page.locator('.toy-plus').first();
  const before = await cap.evaluate((el: HTMLElement) => el.style.left + '/' + el.style.top);
  await page.getByRole('button', { name: 'Play train' }).click();
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await expect
    .poll(() => cap.evaluate((el: HTMLElement) => el.style.left + '/' + el.style.top))
    .not.toBe(before);
  const viewport = page.viewportSize()!;
  const x = viewport.width * 0.45;
  const y = viewport.height * 0.4;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -180);
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.down();
  await page.mouse.move(x + 75, y + 20, { steps: 4 });
  await page.mouse.up();
  await expect(follow).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Pause train' })).toBeVisible();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
});

test('shows oriented choices at an open end and lights both joints of the final curve', async ({
  page,
  isMobile,
}, testInfo) => {
  await start(page);
  const cap = page.getByRole('button', { name: 'Add track piece at start' });
  await cap.click();
  await expect(cap).toHaveAttribute('aria-expanded', 'true');
  const picker = page.getByRole('group', { name: 'Choose a piece for this end' });
  await expect(picker.getByRole('button')).toHaveCount(isMobile ? 4 : 3);
  const choice = picker.getByRole('button', { name: 'Straight', exact: true });
  const choiceBox = (await choice.boundingBox())!;
  const capBox = (await cap.boundingBox())!;
  if (isMobile) expect(choiceBox.y).toBeGreaterThan(page.viewportSize()!.height / 2);
  else expect(Math.hypot(choiceBox.x - capBox.x, choiceBox.y - capBox.y)).toBeLessThan(260);
  await page.screenshot({ path: testInfo.outputPath('cap-choices.png') });
  await cap.click();
  await page.getByRole('button', { name: 'Track pieces' }).click();
  await page.getByRole('button', { name: 'Curve left', exact: true }).click();
  const x = capBox.x + capBox.width / 2;
  const y = capBox.y + capBox.height / 2;
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y);
  await expect(page.locator('.toy-plus.is-snap')).toHaveCount(2);
  await page.getByRole('button', { name: 'Place track' }).click();
  await expect(page.getByRole('button', { name: /Add track piece/ })).toHaveCount(0);
  expect((await saved(page))!.past).toHaveLength(1);
});

test('keeps raised-end icons upright and fits the bridge names inside the choices', async ({
  page,
}, testInfo) => {
  await start(page);
  const end = page.getByRole('button', { name: 'Add track piece at start', exact: true });
  await end.click();
  await page.getByRole('button', { name: 'Raise this end' }).click();
  await page.getByRole('button', { name: 'Show my town' }).click();
  await end.click();
  await page.evaluate(() => document.fonts.ready);
  for (const name of ['Wooden viaduct', 'Grassy hill tunnel', 'Ramp up']) {
    const choice = page.getByRole('button', { name, exact: true });
    await expect(choice).toBeInViewport();
    await expect(choice.locator('img')).toHaveCSS('transform', 'none');
    const inset = await choice.evaluate((button) => {
      const text = document.createRange();
      text.selectNodeContents(button.querySelector('span')!);
      const label = text.getBoundingClientRect();
      const card = button.getBoundingClientRect();
      return Math.min(label.left - card.left, card.right - label.right, card.bottom - label.bottom);
    });
    expect(inset, name).toBeGreaterThanOrEqual(3);
  }
  await page.screenshot({ path: testInfo.outputPath('raised-end-choices.png') });
});

test('keeps the next open end reachable as track grows off the table edge', async ({ page }) => {
  const layout = {
    version: 1,
    start: { x: -70, z: 0, heading: 0 },
    segments: [{ kind: 'straight', variant: 'classic' }],
    scenery: [],
  };
  await page.addInitScript(
    ({ key, layout }) => localStorage.setItem(key, JSON.stringify({ current: layout, past: [] })),
    { key: storageKey, layout },
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const end = page.getByRole('button', { name: 'Add track piece at end' });
  const straight = page.getByRole('button', { name: 'Straight', exact: true });
  for (let i = 0; i < 4; i++) {
    await end.click();
    await straight.click();
    await expect(end).toBeVisible();
  }
  const cap = (await end.boundingBox())!;
  const viewport = page.viewportSize()!;
  const x = (cap.x + cap.width / 2) / viewport.width;
  const y = (cap.y + cap.height / 2) / viewport.height;
  expect(x).toBeGreaterThan(0.03);
  expect(x).toBeLessThan(0.97);
  expect(y).toBeGreaterThan(0.04);
  expect(y).toBeLessThan(0.89);
  // Only the necessary pan: the new connector stays near the edge it reached.
  expect(Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5))).toBeGreaterThan(0.3);
  expect((await saved(page))!.current.segments).toHaveLength(5);
});

test('previews the selected coach and returns to the playroom with Escape', async ({ page }) => {
  await start(page);
  const canvas = page.locator('#railway-canvas');
  const pixelSize = () => canvas.evaluate((el: HTMLCanvasElement) => [el.width, el.height]);
  const dimensions = await pixelSize();
  const engineImage = await page
    .getByRole('button', { name: 'Train', exact: true })
    .locator('img')
    .getAttribute('src');
  await canvas.focus();
  await canvas.press('[');
  await canvas.press(']');
  const options = page.getByRole('button', { name: '3D print' });
  await page.getByRole('button', { name: 'Piece options' }).click();
  await options.click();
  const print = page.getByRole('group', { name: '3D print preview' });
  await expect(print.getByText('Coach')).toBeVisible();
  const preview = print.locator('.toy-print-preview');
  await expect(preview).toHaveJSProperty('complete', true);
  expect(await preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  expect(await preview.getAttribute('src')).not.toBe(engineImage);
  expect(await pixelSize()).toEqual(dimensions);
  await page.keyboard.press('Escape');
  await expect(options).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Piece options' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Toy tools' })).toBeVisible();
  expect(await saved(page)).toEqual({ current: starterLayout(), past: [] });
});
