import { test, expect } from '@playwright/test';

const ROUTES = ['/', '/auth', '/docs', '/dashboard', '/identity', '/intelligence', '/gate', '/evidence', '/shield', '/cortex', '/settings'];

test.describe('Integrity Console v0.7 flat dark observability', () => {
  test('uses canonical shared tokens on /dashboard', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.locator('.ic-shell')).toBeVisible();
    const tokens = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        bg: cs.getPropertyValue('--bg').trim(),
        raise: cs.getPropertyValue('--bg-raise').trim(),
        raise2: cs.getPropertyValue('--bg-raise2').trim(),
        accent: cs.getPropertyValue('--accent').trim(),
      };
    });
    expect(tokens).toEqual({
      bg: '#0b0e13',
      raise: '#11151d',
      raise2: '#171c26',
      accent: '#36a7ff',
    });
    await expect(page.getByText('ONTOLOGY v0.7.0').first()).toBeVisible();
  });

  for (const route of ROUTES) {
    test(`no horizontal overflow at 390px: ${route}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(route);
      await page.waitForTimeout(400);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    });
  }
});
