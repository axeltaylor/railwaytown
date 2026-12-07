import { type Page } from '@playwright/test';

export async function enterTown(page: Page) {
  const load = page.getByRole('button', { name: 'Load town', exact: true });
  if (await load.isEnabled()) await load.click();
  else await page.getByRole('button', { name: 'New town', exact: true }).click();
  await page.getByRole('button', { name: /^Slot 1 / }).click();
}

export async function reloadTown(page: Page) {
  await page.reload();
  await page.getByRole('button', { name: 'Load town', exact: true }).click();
  await page.getByRole('button', { name: /^Slot 1 / }).click();
}
