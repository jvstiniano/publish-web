import { expect, type Page } from '@playwright/test';

export const E2E_API_BASE_URL = process.env.E2E_API_BASE_URL ?? 'http://localhost:8000';
export const E2E_ADMIN_USERNAME = process.env.E2E_ADMIN_USERNAME ?? 'admin';
export const E2E_ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? 'admin';

/** Signs in through `/login` and waits until `/flatplan` is active. */
export async function loginViaUi(
  page: Page,
  username = E2E_ADMIN_USERNAME,
  password = E2E_ADMIN_PASSWORD,
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel(/Usuario/i).fill(username);
  await page.getByLabel(/Contraseña/i).fill(password);
  await page.getByRole('button', { name: /Ingresar/i }).click();
  await expect(page).toHaveURL(/\/flatplan/, { timeout: 15_000 });
}
