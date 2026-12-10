import { expect } from '@playwright/test';
import { test } from './classic-fixture';

test.use({ locale: 'ca-ES', reducedMotion: 'reduce' });

test('switches languages in the main menu, preserves the open town and remembers the choice', async ({
  page,
  hasTouch,
}, testInfo) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const canvas = page.locator('#railway-canvas');
  const html = page.locator('html');
  const save = () => page.evaluate(() => localStorage.getItem('railwaytown.playroom.v1'));
  await page.goto('/');

  await expect(html).toHaveAttribute('lang', 'ca');
  await expect(page).toHaveTitle('Railway Town · Trens de fusta');
  const picker = button('Idioma · Català');
  await expect(picker).toBeInViewport({ ratio: 1 });
  if (hasTouch) await picker.tap();
  else {
    await picker.focus();
    await page.keyboard.press('Enter');
  }
  await expect(button('Català')).toBeFocused();
  await expect(button('Català')).toHaveAttribute('aria-pressed', 'true');
  await expect(button('English')).toHaveAttribute('lang', 'en');
  await expect(button('Español')).toHaveAttribute('lang', 'es-ES');
  for (const choice of ['English', 'Español', 'Català']) {
    await expect(button(choice)).toBeInViewport({ ratio: 1 });
    await expect(button(choice).locator('img')).not.toHaveJSProperty('naturalWidth', 0);
  }
  await page.screenshot({ path: testInfo.outputPath('start-menu-languages.png') });
  if (hasTouch) await button('Español').tap();
  else {
    await page.keyboard.press('ArrowUp');
    await expect(button('Español')).toBeFocused();
    await page.keyboard.press('Enter');
  }

  await expect(html).toHaveAttribute('lang', 'es-ES');
  await expect(button('Idioma · Español')).toBeFocused();
  await button('Nuevo pueblo').click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Elige un espacio');
  await button('Espacio 1 Vacío').click();
  await expect(canvas).toBeFocused();
  const originalCanvas = await canvas.elementHandle();
  const originalSave = await save();
  const track = button('Piezas de vía');
  await track.click();
  await expect(page.getByRole('group', { name: 'Elige una pieza de vía' })).toBeVisible();
  await expect(button('Curva a la izquierda')).toBeVisible();

  await expect(button('Idioma · Español')).toBeHidden();
  await button('Menú principal').click();
  await button('Idioma · Español').click();
  await button('Català').click();
  await button('Continua el poble · Espai 1').click();
  await expect(page.getByRole('group', { name: 'Tria una peça de via' })).toBeVisible();
  await expect(button('Corba a l’esquerra')).toBeInViewport({ ratio: 1 });
  await expect(button('Peces de via')).toHaveAttribute('aria-expanded', 'true');
  await expect(canvas).toHaveAccessibleName(/Circuit de fusta/);
  expect(await originalCanvas!.evaluate((element) => element.isConnected)).toBe(true);
  expect(await save()).toBe(originalSave);
  await page.screenshot({ path: testInfo.outputPath('playroom-catalan.png') });

  await button('Menú principal').click();
  await picker.click();
  await button('English').click();
  await expect(button('Continue town · Slot 1')).toBeVisible();
  await page.reload();
  await expect(html).toHaveAttribute('lang', 'en');
  await expect(button('Language · English')).toBeVisible();
  await button('Load town').click();
  await page.getByRole('button', { name: /^Slot 1 / }).click();
  expect(await save()).toBe(originalSave);
});

test('keeps the language row and choices reachable in a narrow portrait menu', async ({
  page,
  hasTouch,
}, testInfo) => {
  if (hasTouch) await page.setViewportSize({ width: 320, height: 640 });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/');

  const picker = button('Idioma · Català');
  await expect(picker).toBeInViewport({ ratio: 1 });
  await expect(picker.getByText('Idioma', { exact: true })).toBeVisible();
  await expect(picker.getByText('Català', { exact: true })).toBeVisible();
  const bounds = (await picker.boundingBox())!;
  const load = (await button('Carrega un poble').boundingBox())!;
  expect(bounds.x).toBe(load.x);
  expect(bounds.width).toBe(load.width);
  expect(bounds.y).toBeGreaterThan(load.y + load.height);

  await picker.click();
  const options = page.getByRole('group', { name: 'Idioma', exact: true });
  await expect(options).toBeInViewport({ ratio: 1 });
  const optionsBounds = (await options.boundingBox())!;
  const openButton = (await picker.boundingBox())!;
  expect(optionsBounds.y).toBeGreaterThan(openButton.y + openButton.height);
  await expect(options).toHaveCSS('animation-name', 'none');
  await page.screenshot({ path: testInfo.outputPath('main-menu-language-row.png') });
  await page.keyboard.press('Escape');
  await expect(picker).toBeFocused();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await picker.click();
  await expect(options).toHaveCSS('animation-name', 'language-options-rise');
  await page.getByRole('heading', { name: 'Railway Town' }).click();
  await expect(picker).toHaveAttribute('aria-expanded', 'false');
  await button('Poble nou').click();
  await button('Espai 1 Buit').click();
  await expect(picker).toBeHidden();
});
