import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers/auth';

test.describe('§7 E2E Flow 4: Place ad booking and verify usable area', () => {
  test('creates a booking, places it on the page grid, and updates AdSpaceRead metrics', async ({
    page,
  }) => {
    const suffix = Date.now().toString().slice(-6);
    const advertiser = `E2E Anunciante ${suffix}`;

    await loginViaUi(page);
    await page.goto('/advertising');

    await page.getByRole('button', { name: /Nueva reserva/i }).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel(/Anunciante/i).fill(advertiser);
    await drawer.getByLabel(/Columnas/i).fill('2');
    await drawer.getByLabel(/Módulos de alto/i).fill('3');
    await drawer.getByRole('button', { name: /^Guardar$/i }).click();

    await expect(page.getByText(advertiser)).toBeVisible({ timeout: 10_000 });

    // Arm placement and click grid cell (Col 1, Row 1)
    const metricsBefore = await page.getByTestId('ad-space-metrics').innerText();
    await page.getByRole('button', { name: /Ubicar en grilla/i }).first().click();
    await page.getByRole('button', { name: 'Col 1 Row 1' }).click();

    await expect(page.getByTestId('page-ad-grid').getByText(advertiser)).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId('ad-space-metrics')).not.toHaveText(metricsBefore);
  });
});
