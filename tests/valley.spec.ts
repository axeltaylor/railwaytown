import { expect } from '@playwright/test';
import { test } from './classic-fixture';
import { enterTown, reloadTown } from './start-town';

test('builds a mountain valley, swaps a straight, and reloads and prints the mountains', async ({
  page,
  isMobile,
}, testInfo) => {
  const key = 'railwaytown.playroom.v1';
  const town = {
    version: 1,
    start: { x: -70, z: 0, heading: 0 },
    segments: [{ kind: 'straight', variant: 'classic' }],
    scenery: [],
  };
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ key, town }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ current: town, past: [] }));
    },
    { key, town },
  );
  await page.goto('/');
  await enterTown(page);
  const cap = (await button('Add track piece at end').boundingBox())!;
  await button('Track pieces').click();
  const choice = button('Mountain valley');
  await expect(choice).toBeInViewport();
  await expect(choice.locator('img')).toHaveJSProperty('complete', true);
  await choice.click();
  const x = cap.x + cap.width / 2;
  const y = cap.y + cap.height / 2;
  if (isMobile) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y);
  await expect(page.locator('.toy-plus.is-snap')).toHaveAttribute(
    'aria-label',
    'Add track piece at end',
  );
  await button('Place track').click();
  await expect
    .poll(async () => (await saved()).current.segments)
    .toEqual([...town.segments, { kind: 'valley', variant: 'classic' }]);
  await page.keyboard.press('Escape');
  await page.locator('#railway-canvas').focus();
  await page.keyboard.press(']');
  await button('Swap piece').click();
  await button('Mountain valley').click();
  const built = await saved();
  expect(built.current.segments).toEqual(Array(2).fill({ kind: 'valley', variant: 'classic' }));
  expect(built.past).toHaveLength(2);
  await reloadTown(page);
  expect(await saved()).toEqual(built);
  await button('Show my town').click();
  await page.screenshot({ path: testInfo.outputPath('mountain-valley.png') });
  await page.locator('#railway-canvas').focus();
  await page.keyboard.press(']');
  await button('Piece options').click();
  await button('3D print').click();
  await expect(page.locator('.toy-print-preview')).toHaveJSProperty('complete', true);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button('Download STL').click(),
  ]);
  expect(download.suggestedFilename()).toBe('railwaytown-classic-valley-mm.stl');
  expect(await download.failure()).toBeNull();
  await page.keyboard.press('Escape');
  await button('Undo last action').click();
  expect((await saved()).current.segments[0]).toEqual(town.segments[0]);
});

test('offers both valley bends and swaps them into a continuous mountain route', async ({
  page,
}, testInfo) => {
  const key = 'railwaytown.playroom.v1';
  const town = {
    version: 1,
    start: { x: -110, z: 180, heading: 0 },
    segments: ['left', 'straight', 'right'].map((kind) => ({ kind, variant: 'classic' })),
    scenery: [],
  };
  const saved = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(
    ({ key, town }) => {
      if (!localStorage.getItem(key))
        localStorage.setItem(key, JSON.stringify({ current: town, past: [] }));
    },
    { key, town },
  );
  await page.goto('/');
  await enterTown(page);
  await button('Track pieces').click();
  const choices = ['Valley curve left', 'Mountain valley', 'Valley curve right'];
  for (const choice of choices) {
    await expect(button(choice)).toBeInViewport();
    await expect(button(choice).locator('img')).toHaveJSProperty('complete', true);
  }
  await page.screenshot({ path: testInfo.outputPath('valley-tray.png') });
  for (let index = 0; index < choices.length; index++) {
    await page.keyboard.press('Escape');
    await page.locator('#railway-canvas').focus();
    for (let i = 0; i <= index; i++) await page.keyboard.press(']');
    await button('Swap piece').click();
    await button(choices[index]).click();
  }
  const built = await saved();
  expect(built.current.segments.map(({ kind }: { kind: string }) => kind)).toEqual([
    'left-valley',
    'valley',
    'right-valley',
  ]);
  expect(built.past).toHaveLength(3);
  await reloadTown(page);
  expect(await saved()).toEqual(built);
  await button('Show my town').click();
  await page.screenshot({ path: testInfo.outputPath('valley-curves.png') });
  for (const [index, kind] of [
    [0, 'left-valley'],
    [2, 'right-valley'],
  ] as const) {
    await page.keyboard.press('Escape');
    await page.locator('#railway-canvas').focus();
    for (let i = 0; i <= index; i++) await page.keyboard.press(']');
    await expect(page.getByRole('group', { name: 'Selected piece actions' })).toContainText(
      choices[index],
    );
    await button('Piece options').click();
    await button('3D print').click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      button('Download STL').click(),
    ]);
    expect(download.suggestedFilename()).toBe(`railwaytown-classic-${kind}-mm.stl`);
    expect(await download.failure()).toBeNull();
    await button('Back').click();
    await button('Close selected piece').click();
  }
});
