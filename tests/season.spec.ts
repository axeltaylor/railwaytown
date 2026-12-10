import { expect, test, type Page } from '@playwright/test';

test.use({ timezoneId: 'Europe/Madrid', locale: 'en-US' });

const storageKey = 'railwaytown.playroom.v1';
const normalLogo = '/start-menu/railway-town.webp';
const festiveLogo = '/start-menu/railway-town-christmas.webp';

async function checkSeason(page: Page, christmas: boolean) {
  const logo = christmas ? festiveLogo : normalLogo;
  const menu = page.locator('#start-menu');
  const greeting = menu.locator('.start-menu-greeting');
  const heading = page.getByRole('heading', { name: 'Railway Town' });
  const decorations = () =>
    heading.locator('span').evaluateAll(([railway, town]) => ({
      railway: getComputedStyle(railway, '::before').backgroundImage,
      town: getComputedStyle(town, '::before').backgroundImage,
      tree: getComputedStyle(town, '::after').backgroundImage,
    }));
  if (christmas) {
    await expect(menu).toHaveClass(/\bchristmas\b/);
    await expect(greeting).toHaveText('Merry Christmas!');
    await expect(greeting).toBeVisible();
    await expect.poll(decorations).toMatchObject({
      railway: expect.stringContaining('railway-snow.svg'),
      town: expect.stringContaining('town-snow.svg'),
      tree: expect.stringContaining('title-christmas-tree.svg'),
    });
    await expect(heading).toBeVisible();
  } else {
    await expect(menu).not.toHaveClass(/\bchristmas\b/);
    await expect(greeting).toBeHidden();
    await expect.poll(decorations).toEqual({ railway: 'none', town: 'none', tree: 'none' });
  }
  await expect(menu.locator('.start-menu-logo')).toHaveAttribute('src', logo);
  await expect
    .poll(() =>
      menu.locator('.start-menu-logo').evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBe(360);
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', logo);
  await expect(page.locator('#town-demo')).toBeVisible();
}

function snowStyle(page: Page) {
  return page.locator('.start-menu-demo').evaluate((element) => {
    const style = getComputedStyle(element, '::before');
    return { animation: style.animationName, events: style.pointerEvents, content: style.content };
  });
}

test('shows the Christmas logo, winter town and gentle accessible snow', async ({
  page,
}, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-12-10T12:00:00Z'));
  await page.goto('/');
  await checkSeason(page, true);
  await expect
    .poll(() => snowStyle(page))
    .toMatchObject({
      animation: 'christmas-snow',
      events: 'none',
    });
  await expect(page.getByRole('button', { name: 'New town', exact: true })).toBeInViewport({
    ratio: 1,
  });
  await expect(page.getByRole('button', { name: 'Load town', exact: true })).toBeInViewport({
    ratio: 1,
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => snowStyle(page)).toMatchObject({ animation: 'none', content: '""' });
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f3f6f1');
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
  await page.screenshot({ path: testInfo.outputPath('christmas-homepage.png') });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Language · English').click();
  await button('Español').click();
  await expect(page.getByText('¡Feliz Navidad!', { exact: true })).toBeVisible();
  await button('Idioma · Español').click();
  await button('Català').click();
  await expect(page.getByText('Bon Nadal!', { exact: true })).toBeVisible();
});

test('ends Christmas at local midnight without changing saved towns', async ({
  page,
}, testInfo) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2027-01-06T22:55:00Z') });
  await page.goto('/');
  await checkSeason(page, true);
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('New town').click();
  await button('Slot 1 Empty').click();
  await expect(page.locator('#railway-canvas')).toBeVisible();
  const save = await page.evaluate((key) => localStorage.getItem(key), storageKey);
  expect(save).not.toBeNull();
  const festive = JSON.parse(save!).current;
  expect(festive.theme).toBe('christmas');
  expect(festive.engine).toBe('santa-sleigh');
  expect(
    festive.segments.every((piece: { variant: string }) => piece.variant === 'christmas'),
  ).toBe(true);
  expect(festive.scenery.map((prop: { kind: string }) => prop.kind)).toContain('christmas-station');
  const playroom = page.locator('#playroom');
  const playroomSnow = () =>
    playroom.evaluate((element) => {
      const style = getComputedStyle(element, '::before');
      return {
        animation: style.animationName,
        events: style.pointerEvents,
        content: style.content,
      };
    });
  await expect(playroom).toHaveClass(/\bchristmas\b/);
  await expect
    .poll(playroomSnow)
    .toMatchObject({ animation: 'none', content: '""', events: 'none' });
  await page.screenshot({ path: testInfo.outputPath('christmas-new-town.png') });
  await button('Track pieces').click();
  await expect(page.getByRole('button', { name: /Build style.*Christmas/ })).toBeVisible();
  await button('Main menu').click();
  await checkSeason(page, true);
  await page.clock.fastForward(6 * 60_000);
  await checkSeason(page, false);
  await expect.poll(() => snowStyle(page)).toMatchObject({ content: 'none', animation: 'none' });
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#fcf6e8');
  await expect(button('Continue town · Slot 1')).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(save);
  await page.screenshot({ path: testInfo.outputPath('classic-homepage.png') });
  await button('Continue town · Slot 1').click();
  await expect(page.locator('#railway-canvas')).toBeVisible();
  await expect(playroom).toHaveClass(/\bchristmas\b/);
  await page.reload();
  await button('Load town').click();
  await page.getByRole('button', { name: /^Slot 1 / }).click();
  await expect(playroom).toHaveClass(/\bchristmas\b/);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(playroomSnow).toMatchObject({ animation: 'christmas-snow', events: 'none' });
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBe(save);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await button('Main menu').click();
  await button('New town').click();
  await button('Slot 2 Empty').click();
  await expect(playroom).not.toHaveClass(/\bchristmas\b/);
  await expect.poll(playroomSnow).toMatchObject({ animation: 'none', content: 'none' });
  const normal = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key + '.slot2')!).current,
    storageKey,
  );
  expect(normal.theme).toBeUndefined();
  expect(normal.engine).toBeUndefined();
  expect(normal.segments[0].variant).toBe('classic');
});

test('automatically starts Christmas again on December 1', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2027-11-30T22:59:30Z') });
  await page.goto('/');
  await checkSeason(page, false);
  await page.clock.fastForward(60_000);
  await checkSeason(page, true);
});
