import { expect } from '@playwright/test';
import { routesOf, type Layout } from '../src/world/layout';
import { test } from './classic-fixture';
import { enterTown, reloadTown } from './start-town';

test('removes a middle piece from a closed loop without moving its neighbours', async ({
  page,
}) => {
  const saved = () =>
    page.evaluate(() => {
      return JSON.parse(localStorage.getItem('railwaytown.playroom.v1')!) as {
        current: Layout;
        past: Layout[];
      };
    });
  await page.goto('/');
  await enterTown(page);
  await page.getByRole('button', { name: 'Close the loop' }).click();
  await page.getByRole('button', { name: 'Build loop' }).click();
  const caps = page.getByRole('button', { name: /Add track piece/ });
  await expect(caps).toHaveCount(0);
  const loop = await saved();
  const before = routesOf(loop.current)[0];
  expect(before.closed).toBe(true);

  const canvas = page.locator('#railway-canvas');
  await canvas.press(']');
  await canvas.press(']');
  const remove = page.getByRole('button', { name: 'Remove track' });
  await expect(remove).toBeEnabled();
  await remove.click();
  await expect(caps).toHaveCount(2);
  const opened = await saved();
  const after = routesOf(opened.current)[0];
  expect(after.closed).toBe(false);
  expect(opened.current.segments).toEqual([
    ...loop.current.segments.slice(2),
    loop.current.segments[0],
  ]);
  expect(opened.current.scenery).toEqual(loop.current.scenery);
  expect(opened.past).toEqual([...loop.past, loop.current]);
  const remaining = [...before.spans.slice(2), before.spans[0]];
  for (const [i, span] of after.spans.entries()) {
    expect(span.start.x).toBeCloseTo(remaining[i].start.x);
    expect(span.start.z).toBeCloseTo(remaining[i].start.z);
    expect(Math.cos(span.start.heading - remaining[i].start.heading)).toBeCloseTo(1);
  }
  await reloadTown(page);
  await expect(caps).toHaveCount(2);
  expect(await saved()).toEqual(opened);
  await page.getByRole('button', { name: 'Undo last action' }).click();
  await expect(caps).toHaveCount(0);
  expect(await saved()).toEqual(loop);
});
