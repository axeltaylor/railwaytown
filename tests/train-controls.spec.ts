import { expect, type Locator } from '@playwright/test';
import { test } from './classic-fixture';
import { ca } from '../src/i18n/ca';
import { en } from '../src/i18n/en';
import { es } from '../src/i18n/es';

async function expectContained(panel: Locator, count: number) {
  await expect(panel).toBeInViewport({ ratio: 1 });
  const buttons = panel.getByRole('button');
  await expect(buttons).toHaveCount(count);
  const bounds = (await panel.boundingBox())!;
  for (const button of await buttons.all()) {
    await expect(button).toBeInViewport({ ratio: 1 });
    const box = (await button.boundingBox())!;
    // Keep room for the 3px focus outline and its 4px offset.
    expect(box.x).toBeGreaterThanOrEqual(bounds.x + 7);
    expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width - 7);
    expect(box.y).toBeGreaterThanOrEqual(bounds.y + 7);
    expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height - 7);
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
}

for (const [locale, labels] of [
  ['en-US', en],
  ['es-ES', es],
  ['ca-ES', ca],
] as const) {
  test.describe(locale, () => {
    test.use({ locale, reducedMotion: 'reduce' });

    test('keeps every train control inside its tray when labels and carriages change', async ({
      page,
      isMobile,
    }, testInfo) => {
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await page.goto('/');
      await button(labels.newTown).click();
      await button(labels.slot.replace('{slot}', '1') + ' ' + labels.empty).click();
      await button(labels.train).click();
      const panel = page.getByRole('group', { name: labels.trainControls, exact: true });
      await page.evaluate(() => document.fonts.ready);
      await expectContained(panel, 6);
      await button(labels.useWagon).click();
      await expectContained(panel, 7);
      await button(labels.playTrain).click();
      await button(labels.loadMilk).click();
      await expect(button(labels.pauseTrain)).toBeVisible();
      await expect(button(labels.unloadMilk)).toBeVisible();
      await expectContained(panel, 7);
      if (!isMobile) {
        const controls = await panel.getByRole('button').all();
        const boxes = await Promise.all(controls.map((control) => control.boundingBox()));
        expect(new Set(boxes.map((box) => box!.y)).size).toBe(1);
      }
      await button(labels.useCoach).focus();
      await page.screenshot({ path: testInfo.outputPath('train-controls.png') });
      // Intermediate widths used to fall between the desktop size cap and mobile wrapping.
      for (const width of isMobile ? [320] : [800, 601]) {
        await page.setViewportSize({ width, height: 700 });
        await expectContained(panel, 7);
      }
      await button(labels.pauseTrain).click();
      await button(labels.useSantaSleigh).click();
      await expectContained(panel, 4);
      await button(labels.useLocomotive).click();
      await expectContained(panel, 7);
      // The dedicated train shelf and collection replace the dock, and must fit the same
      // narrow widths even when the localized wagon names occupy several lines.
      await button(labels.buildTrain).click();
      await expectContained(page.getByRole('group', { name: labels.buildTrain, exact: true }), 3);
      await button(labels.addWagon).click();
      await expectContained(page.getByRole('group', { name: labels.chooseWagon, exact: true }), 7);
      await button(labels.back).click();
      await expect(button(labels.addWagon)).toBeFocused();
      await button(labels.back).click();
      await expectContained(panel, 7);
    });
  });
}
