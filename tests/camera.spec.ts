import { expect, type Page } from '@playwright/test';
import { test } from './classic-fixture';
import { enterTown } from './start-town';

type Point = { x: number; y: number };

async function start(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await enterTown(page);
  await expect(page.getByRole('button', { name: 'Track pieces' })).toBeVisible();
}

async function caps(page: Page): Promise<Point[]> {
  return page.locator('.toy-plus').evaluateAll((elements) =>
    elements.map((el) => ({
      x: parseFloat((el as HTMLElement).style.left),
      y: parseFloat((el as HTMLElement).style.top),
    })),
  );
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const separation = (points: Point[]) => distance(points[0], points[1]);
const save = (page: Page) => page.evaluate(() => localStorage.getItem('railwaytown.playroom.v1'));
const orientation = ([a, b]: Point[]) => Math.atan2(b.y - a.y, b.x - a.x);
const turnBetween = (before: Point[], after: Point[]) => {
  const angle = orientation(after) - orientation(before);
  return (Math.atan2(Math.sin(angle), Math.cos(angle)) * 180) / Math.PI;
};

async function touchGesture(page: Page, center: Point) {
  const cdp = await page.context().newCDPSession(page);
  let previous = { scale: 1, delta: { x: 0, y: 0 }, turn: 0 };
  const points = ({ scale, delta, turn }: typeof previous) =>
    [-1, 1].map((sign, i) => ({
      x: center.x + sign * 35 * scale * Math.cos((turn * Math.PI) / 180) + delta.x,
      y: center.y + sign * 35 * scale * Math.sin((turn * Math.PI) / 180) + delta.y,
      id: i + 1,
    }));
  return {
    async begin() {
      previous = { scale: 1, delta: { x: 0, y: 0 }, turn: 0 };
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: points(previous),
      });
    },
    async move(scale: number, delta: Point, turn = 0) {
      for (let i = 1; i <= 6; i++) {
        const t = i / 6;
        await cdp.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: points({
            scale: previous.scale + (scale - previous.scale) * t,
            delta: {
              x: previous.delta.x + (delta.x - previous.delta.x) * t,
              y: previous.delta.y + (delta.y - previous.delta.y) * t,
            },
            turn: previous.turn + (turn - previous.turn) * t,
          }),
        });
      }
      previous = { scale, delta, turn };
    },
    async end(cancel = false) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: cancel ? 'touchCancel' : 'touchEnd',
        touchPoints: [],
      });
    },
    async singleDrag(delta: Point) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ ...center, id: 1 }],
      });
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: center.x + delta.x, y: center.y + delta.y, id: 1 }],
      });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
  };
}

async function openCamera(page: Page) {
  const button = page.getByRole('button', { name: 'Camera controls' });
  if ((await button.getAttribute('aria-expanded')) === 'false') await button.click();
  return page.getByRole('group', { name: 'Camera actions' });
}

test('camera palette stays compact and provides reversible zoom and quarter turns', async ({
  page,
}, testInfo) => {
  await start(page);
  const initial = await save(page);
  const button = page.getByRole('button', { name: 'Camera controls' });
  const palette = page.getByRole('group', { name: 'Camera actions' });
  await expect(palette).toBeHidden();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  const before = await caps(page);
  await openCamera(page);
  await expect(palette).toBeVisible();
  await expect(palette.getByRole('button')).toHaveCount(6);
  const viewport = page.viewportSize()!;
  const bounds = (await palette.boundingBox())!;
  expect(bounds.x).toBeGreaterThanOrEqual(0);
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
  expect(bounds.y + bounds.height).toBeLessThan(viewport.height);
  await page.screenshot({ path: testInfo.outputPath('camera-palette.png') });
  await palette.getByRole('button', { name: 'Zoom in' }).click();
  await expect
    .poll(async () => separation(await caps(page)))
    .toBeGreaterThan(separation(before) * 1.2);
  await palette.getByRole('button', { name: 'Zoom out' }).click();
  await expect
    .poll(async () => Math.abs(separation(await caps(page)) - separation(before)))
    .toBeLessThan(1);
  await palette.getByRole('button', { name: 'Turn table right' }).click();
  await expect.poll(async () => distance((await caps(page))[0], before[0])).toBeGreaterThan(10);
  await palette.getByRole('button', { name: 'Turn table left' }).click();
  await expect.poll(async () => distance((await caps(page))[0], before[0])).toBeLessThan(2);
  await page.keyboard.press('Escape');
  await expect(palette).toBeHidden();
  await expect(button).toBeFocused();
  expect(await save(page)).toEqual(initial);
});

test('wheel zoom keeps the world beneath the pointer', async ({ page }) => {
  await start(page);
  const initial = await save(page);
  const before = await caps(page);
  const viewport = page.viewportSize()!;
  const pivot = { x: viewport.width * 0.65, y: viewport.height * 0.32 };
  await page.mouse.move(pivot.x, pivot.y);
  await page.mouse.wheel(0, -160);
  await expect
    .poll(async () => separation(await caps(page)))
    .toBeGreaterThan(separation(before) * 1.015);
  const after = await caps(page);
  const scale = separation(after) / separation(before);
  for (let i = 0; i < before.length; i++) {
    const expected = {
      x: pivot.x + (before[i].x - pivot.x) * scale,
      y: pivot.y + (before[i].y - pivot.y) * scale,
    };
    expect(distance(expected, after[i])).toBeLessThan(3);
  }
  expect(await save(page)).toEqual(initial);
});

test('two fingers pan and pinch without placing a toy', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'Requires touch input');
  await start(page);
  const initial = await save(page);
  const viewport = page.viewportSize()!;
  const center = { x: viewport.width * 0.5, y: viewport.height * 0.32 };
  const touch = await touchGesture(page, center);
  const gesture = async (scale: number, delta: Point, turn = 0) => {
    await touch.begin();
    await touch.move(scale, delta, turn);
    await touch.end();
  };
  const before = await caps(page);
  await gesture(1, { x: 45, y: 18 });
  await expect.poll(async () => (await caps(page))[0].x - before[0].x).toBeGreaterThan(20);
  const panned = await caps(page);
  await gesture(1.5, { x: 0, y: 0 });
  await expect
    .poll(async () => separation(await caps(page)))
    .toBeGreaterThan(separation(panned) * 1.25);
  let palette = await openCamera(page);
  await palette.getByRole('button', { name: 'Find train' }).click();
  const following = await caps(page);
  await gesture(1.3, { x: 0, y: 0 });
  await expect
    .poll(async () => separation(await caps(page)))
    .toBeGreaterThan(separation(following) * 1.15);
  // Twisting and zooming together should not stop the train-follow camera.
  await gesture(0.9, { x: 0, y: 0 }, 75);
  palette = await openCamera(page);
  await expect(palette.getByRole('button', { name: 'Find train' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Camera controls' }).click();
  await gesture(1, { x: -55, y: 10 });
  palette = await openCamera(page);
  await expect(palette.getByRole('button', { name: 'Find train' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await page.getByRole('button', { name: 'Camera controls' }).click();
  await page.getByRole('button', { name: 'Scenery', exact: true }).click();
  await page.getByRole('button', { name: 'Tree', exact: true }).click();
  await gesture(0.8, { x: -20, y: 15 }, -70);
  await expect(page.getByRole('button', { name: 'Place tree', exact: true })).toBeVisible();
  expect(await save(page)).toEqual(initial);
});

test('touch twist keeps a free angle after release and buttons turn from that angle', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'Requires touch input');
  await start(page);
  await page.getByRole('button', { name: 'From above' }).click();
  const initial = await save(page);
  const viewport = page.viewportSize()!;
  const center = { x: viewport.width * 0.65, y: viewport.height * 0.33 };
  const touch = await touchGesture(page, center);
  const before = await caps(page);
  await touch.begin();
  await touch.move(1, { x: 0, y: 0 }, 28);
  await expect.poll(async () => turnBetween(before, await caps(page))).toBeGreaterThan(23);
  await expect.poll(async () => turnBetween(before, await caps(page))).toBeLessThan(33);
  await touch.end();
  const turned = await caps(page);
  expect(turnBetween(before, turned)).toBeCloseTo(28, 0);
  const palette = await openCamera(page);
  await palette.getByRole('button', { name: 'Turn table right' }).click();
  await expect
    .poll(async () => Math.abs(turnBetween(turned, await caps(page)) - 90))
    .toBeLessThan(1);
  await palette.getByRole('button', { name: 'Turn table left' }).click();
  await expect.poll(async () => distance(turned[0], (await caps(page))[0])).toBeLessThan(2);
  expect(await save(page)).toEqual(initial);
});

test('combined touch pan, zoom and free rotation keep the gesture midpoint anchored', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'Requires touch input');
  await start(page);
  await page.getByRole('button', { name: 'From above' }).click();
  const initial = await save(page);
  const viewport = page.viewportSize()!;
  const center = { x: viewport.width * 0.65, y: viewport.height * 0.33 };
  const touch = await touchGesture(page, center);
  const before = await caps(page);
  const scale = 1.3;
  const delta = { x: -24, y: 25 };
  const turn = 72;
  const radians = (turn * Math.PI) / 180;
  await touch.begin();
  await touch.move(scale, delta, turn);
  await expect.poll(async () => turnBetween(before, await caps(page))).toBeGreaterThan(67);
  await touch.end();
  await expect
    .poll(async () => Math.abs(turnBetween(before, await caps(page)) - turn))
    .toBeLessThan(1);
  const after = await caps(page);
  for (let i = 0; i < before.length; i++) {
    // Viewed from above, rotation and scaling share the gesture midpoint.
    const x = before[i].x - center.x;
    const y = before[i].y - center.y;
    const expected = {
      x: center.x + delta.x + (x * Math.cos(radians) - y * Math.sin(radians)) * scale,
      y: center.y + delta.y + (x * Math.sin(radians) + y * Math.cos(radians)) * scale,
    };
    expect(distance(expected, after[i])).toBeLessThan(3);
  }
  // A second twist crosses the azimuth seam without a discontinuity.
  await touch.begin();
  await touch.move(1, { x: 0, y: 0 }, 168);
  await touch.end(true);
  await expect
    .poll(async () => Math.abs(turnBetween(before, await caps(page)) + 120))
    .toBeLessThan(1);
  const turned = await caps(page);
  await touch.singleDrag({ x: -30, y: 25 });
  await expect.poll(async () => (await caps(page))[0].x - turned[0].x).toBeLessThan(-25);
  expect(await save(page)).toEqual(initial);
});

test('pinching or double-tapping playroom controls keeps the page at its scale', async ({
  page,
  hasTouch,
}) => {
  test.skip(!hasTouch, 'Requires touch input');
  await start(page);
  const viewportScale = () => page.evaluate(() => window.visualViewport!.scale);
  const initialScale = await viewportScale();
  const before = await caps(page);
  const button = page.getByRole('button', { name: 'Camera controls' });
  const target = (await button.boundingBox())!;
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(await viewportScale()).toBe(initialScale);

  const palette = await openCamera(page);
  const bounds = (await palette.boundingBox())!;
  const touch = await touchGesture(page, {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  });
  await touch.begin();
  await touch.move(2.4, { x: 0, y: 0 });
  await touch.end();
  expect(await viewportScale()).toBe(initialScale);
  expect(await caps(page)).toEqual(before);
});

test('train view finds the engine and whole-town recovery exits the low angle', async ({
  page,
}, testInfo) => {
  await start(page);
  const initial = await save(page);
  const before = await caps(page);
  let palette = await openCamera(page);
  await palette.getByRole('button', { name: 'Train view' }).click();
  await expect(palette).toBeHidden();
  await expect.poll(async () => distance((await caps(page))[0], before[0])).toBeGreaterThan(15);
  await page.screenshot({ path: testInfo.outputPath('train-level.png') });
  palette = await openCamera(page);
  await expect(palette.getByRole('button', { name: 'Train view' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(palette.getByRole('button', { name: 'Find train' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await palette.getByRole('button', { name: 'Zoom in' }).click();
  await expect(palette.getByRole('button', { name: 'Find train' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Show my town' }).click();
  palette = await openCamera(page);
  await expect(palette.getByRole('button', { name: 'Train view' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(palette.getByRole('button', { name: 'Find train' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  expect(await save(page)).toEqual(initial);
});
