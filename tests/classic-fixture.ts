import { test as base } from '@playwright/test';

/** Nonseasonal interactions use the same classic starting town all year. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.clock.setFixedTime(new Date('2027-07-15T12:00:00Z'));
    await use(page);
  },
});
