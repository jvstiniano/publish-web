import { expect, test } from '@playwright/test';
import { loginViaUi } from './helpers/auth';

test.describe('§7 E2E Flow 2: Create issue and generate flatplan', () => {
  test('creates a 4-page issue in Editorial and generates its flatplan', async ({ page }) => {
    const suffix = Date.now().toString().slice(-6);
    const issueName = `E2E Edición ${suffix}`;

    await loginViaUi(page);
    await page.goto('/editorial');

    await page.getByRole('tab', { name: /Ejemplares/i }).click();
    await page.getByRole('button', { name: /Nuevo ejemplar/i }).click();

    const drawer = page.getByRole('dialog');
    await drawer.getByLabel(/^Nombre/i).fill(issueName);
    await drawer.getByLabel(/Páginas esperadas/i).fill('4');
    await drawer.getByRole('button', { name: /^Guardar$/i }).click();

    await expect(page.getByText(issueName)).toBeVisible({ timeout: 10_000 });

    // Navigate to flatplan and generate 4 pages
    await page.goto('/flatplan');
    const issueSelect = page.getByRole('combobox', { name: /Ejemplar/i });
    await issueSelect.click();
    await page.getByRole('option', { name: issueName }).click();

    await page.getByRole('button', { name: /Generar planillo/i }).click();
    await expect(page.locator('[data-testid^="flatplan-page-"]')).toHaveCount(4, {
      timeout: 15_000,
    });
  });
});
