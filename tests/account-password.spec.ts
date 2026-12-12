import { test, expect } from '@playwright/test';

// Runs as the signed-in e2e editor (playwright.config.ts storageState).
test.describe('Change password page', () => {
  test('is linked from the user menu and shows the form', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'User menu' }).click();
    await page.getByRole('link', { name: 'Change password' }).click();

    await expect(page).toHaveURL(/\/account\/password$/);
    await expect(page.getByRole('heading', { name: 'Cambiar contraseña' })).toBeVisible();
    await expect(page.locator('#change-current-password')).toBeVisible();
    await expect(page.locator('#change-new-password')).toBeVisible();
    await expect(page.locator('#change-confirm-password')).toBeVisible();
  });

  test.describe('signed out', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('redirects to /login', async ({ page }) => {
      await page.goto('/account/password');
      await expect(page).toHaveURL(/\/login$/);
    });
  });
});
