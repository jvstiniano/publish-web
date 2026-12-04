import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers/auth';

test.describe('§7 E2E Flow 3: Create article, save edit, and restore version', () => {
  test('creates an article, updates headline to v0.2, and restores v0.1', async ({ page }) => {
    const suffix = Date.now().toString().slice(-6);
    const assetName = `E2E Artículo ${suffix}`;

    await loginViaUi(page);
    await page.goto('/assets');

    await page.getByRole('button', { name: /Nuevo activo/i }).click();
    const drawer = page.getByRole('dialog');
    await drawer.getByLabel(/^Nombre/i).fill(assetName);
    await drawer.getByRole('button', { name: /^Guardar$/i }).click();

    await expect(page.getByText(assetName)).toBeVisible({ timeout: 10_000 });
    await page.getByText(assetName).first().click();

    // Edit headline and save (auto-checkout + PATCH creates v0.2)
    await page.getByLabel(/Titular \(headline\)/i).fill(`Titular ${suffix}`);
    await page.getByRole('button', { name: /^Guardar$/i }).click();
    await expect(page.getByText('v0.2')).toBeVisible({ timeout: 10_000 });

    // Open version history and restore v0.1
    await page.getByRole('tab', { name: /Historial y diff/i }).click();
    const timeline = page.getByTestId('asset-versions-timeline');
    await expect(timeline).toBeVisible({ timeout: 10_000 });

    const restoreButtons = timeline.getByRole('button', { name: /Restaurar/i });
    await restoreButtons.last().click();
    await expect(page.getByText('v0.3')).toBeVisible({ timeout: 10_000 });
  });
});
