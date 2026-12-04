import { expect, test } from '@playwright/test';
import { E2E_ADMIN_USERNAME, loginViaUi } from './helpers/auth';

test.describe('§7 E2E Flow 1: Login, session refresh, and logout', () => {
  test('logs in, refreshes session across page reload, and logs out', async ({ page }) => {
    await loginViaUi(page);

    // Reload clears in-memory access token and exercises single-flight refresh via sessionStorage
    await page.reload();
    await expect(page).toHaveURL(/\/flatplan/);
    await expect(page.getByRole('heading', { level: 2 })).toBeVisible();

    // Open user menu and log out
    await page.getByRole('button', { name: new RegExp(E2E_ADMIN_USERNAME, 'i') }).click();
    await page.getByRole('menuitem', { name: /Cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/login/, { timeout: 10_000 });
  });
});
