import { test, expect } from '@playwright/test';

test.describe('Login', () => {
  // Start signed out (the chromium project otherwise reuses the editor session).
  test.describe('signed out', () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test('a wrong password shows the translated error and stays on /login', async ({ page }) => {
      await page.goto('/login');
      await page.locator('#login-email').fill('e2e-editor@example.test');
      await page.locator('#login-password').fill('not-the-password');
      await page.getByRole('button', { name: 'Iniciar sesión' }).click();

      await expect(page.getByText(/correo o contraseña incorrectos/i)).toBeVisible();
      await expect(page).toHaveURL(/\/login$/);
    });

    test('a protected page redirects to /login, and the background image loads', async ({ page }) => {
      const image = page.waitForResponse((r) => r.url().includes('parabrisas-medallones') && r.ok());
      await page.goto('/');

      await expect(page).toHaveURL(/\/login$/);
      await image;
      await expect(page.getByRole('heading', { name: 'Rhino Code' })).toBeVisible();
    });

    // Every Rhino app is invite-only (SIGNUP_ENABLED = false).
    test('/signup is not found, and /login shows the invitation notice', async ({ page }) => {
      const response = await page.goto('/signup');
      expect(response?.status()).toBe(404);

      await page.goto('/login');
      await expect(page.getByText(/el acceso es por invitación/i)).toBeVisible();
      await expect(page.getByRole('link', { name: 'Regístrate' })).toHaveCount(0);
    });

    test('/forgot-password opens signed out', async ({ page }) => {
      await page.goto('/forgot-password');

      await expect(page).toHaveURL(/\/forgot-password$/);
      await expect(page.locator('#forgot-email')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Enviar enlace' })).toBeVisible();
    });

    test('/reset-password without a recovery session says the link is no longer valid', async ({ page }) => {
      await page.goto('/reset-password');

      await expect(page).toHaveURL(/\/reset-password$/);
      await expect(page.getByText(/ya no es válido/i)).toBeVisible();
    });

    test('a callback error code shows its fixed message', async ({ page }) => {
      await page.goto('/login?error=link_incomplete');

      await expect(page.getByText('Ese enlace está incompleto. Abre el enlace más reciente de tu correo.')).toBeVisible();
    });

    test('arbitrary ?error= text is never displayed', async ({ page }) => {
      await page.goto('/login?error=Your%20account%20is%20locked.%20Call%20555-0100');

      await expect(page.getByText(/no es válido o ya expiró/i)).toBeVisible();
      await expect(page.getByText(/555-0100/)).toHaveCount(0);
    });
  });

  test('signed in, /login and /signup send you to /', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveURL((url) => url.pathname === '/');

    await page.goto('/signup');
    await expect(page).toHaveURL((url) => url.pathname === '/');
  });

  // /reset-password sets a password without the current one, so a session
  // that did not come from a recovery or invite link cannot use it.
  test('signed in with a password, /reset-password sends you to /', async ({ page }) => {
    await page.goto('/reset-password');
    await expect(page).toHaveURL((url) => url.pathname === '/');
  });
});
