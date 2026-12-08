import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

/**
 * Email links. The shared templates send `{{ .RedirectTo }}?token_hash=…&type=…`,
 * and the auth forms ask for `${origin}/auth/callback` as redirectTo. The
 * handler comes from @rhino-automotive-glass/auth-ui/server. Every test starts
 * from a browser with no cookies: the "opened the email on another device" case.
 *
 * Tokens are generated with the local stack's admin API, exactly as Supabase
 * generates them for the emails.
 */

test.use({ storageState: { cookies: [], origins: [] } });

const LINK_INVALID = 'That link is invalid or has expired. Request a new one and use the latest email.';
const LINK_INCOMPLETE = 'That link is incomplete. Open the latest link from your email.';

function localAdmin() {
  const env = Object.fromEntries(
    execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8' })
      .split('\n')
      .map((l) => l.match(/^([A-Z_]+)="(.*)"$/))
      .filter((m): m is RegExpMatchArray => m !== null)
      .map((m) => [m[1], m[2]]),
  );
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(env.API_URL ?? '')) {
    throw new Error(`Refusing to use a non-local Supabase: ${env.API_URL}`);
  }
  return createClient(env.API_URL, env.SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.test`;
}

async function chooseNewPassword(page: Page, password: string) {
  await page.locator('#new-password').fill(password);
  await page.locator('#confirm-new-password').fill(password);
  await page.getByRole('button', { name: 'Update password' }).click();
}

// /auth/callback is the standard route. The two legacy routes run the same
// handler until they are removed, so links sent before the migration work.
for (const route of ['/auth/callback', '/api/auth/confirm', '/api/auth/callback']) {
  test.describe(`Email links on ${route}`, () => {
    test('a signup confirmation link confirms the account and signs in, on any device', async ({ page }) => {
      const admin = localAdmin();
      const { data, error } = await admin.auth.admin.generateLink({
        type: 'signup',
        email: uniqueEmail('confirm'),
        password: 'confirm-local-password',
      });
      expect(error).toBeNull();
      const userId = data.user!.id;

      try {
        await page.goto(`${route}?token_hash=${data.properties!.hashed_token}&type=signup`);

        // Signed in, as a new account without a role (migration 018)
        await expect(page).toHaveURL((url) => url.pathname === '/');
        await expect(page.getByText('Pending approval')).toBeVisible();

        const { data: after } = await admin.auth.admin.getUserById(userId);
        expect(after.user?.email_confirmed_at).toBeTruthy();
      } finally {
        await admin.auth.admin.deleteUser(userId);
      }
    });

    test('a used or invalid token shows the fixed "invalid" message', async ({ page }) => {
      await page.goto(`${route}?token_hash=not-a-real-token&type=signup`);

      await expect(page).toHaveURL(/\/login\?error=link_invalid$/);
      await expect(page.getByText(LINK_INVALID)).toBeVisible();
    });

    test('a link without a token shows the fixed "incomplete" message', async ({ page }) => {
      await page.goto(`${route}?type=signup`);

      await expect(page).toHaveURL(/\/login\?error=link_incomplete$/);
      await expect(page.getByText(LINK_INCOMPLETE)).toBeVisible();
    });
  });
}

test.describe('Email links on /auth/callback', () => {
  test('a magic link signs an existing user in', async ({ page }) => {
    const { data, error } = await localAdmin().auth.admin.generateLink({
      type: 'magiclink',
      email: 'e2e-pending@example.test', // seed.sql
    });
    expect(error).toBeNull();

    await page.goto(`/auth/callback?token_hash=${data.properties!.hashed_token}&type=magiclink`);

    await expect(page).toHaveURL((url) => url.pathname === '/');
    await expect(page.getByText('Pending approval')).toBeVisible();
  });

  test('`next` cannot redirect to another site', async ({ page }) => {
    const { data } = await localAdmin().auth.admin.generateLink({
      type: 'magiclink',
      email: 'e2e-pending@example.test',
    });

    await page.goto(
      `/auth/callback?token_hash=${data.properties!.hashed_token}&type=magiclink&next=//evil.example`,
    );

    await expect(page).toHaveURL((url) => url.hostname === 'localhost' && url.pathname === '/');
  });

  test('an error that Supabase reports on the link shows the fixed message, not its text', async ({ page }) => {
    await page.goto('/auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid');

    await expect(page).toHaveURL(/\/login\?error=link_invalid$/);
    await expect(page.getByText(LINK_INVALID)).toBeVisible();
    await expect(page.getByText('Email link is invalid')).toHaveCount(0);
  });

  test('a recovery link leads to /reset-password, sets the new password, and works once', async ({ page }) => {
    const admin = localAdmin();
    const email = uniqueEmail('recovery');
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: 'old-local-password',
      email_confirm: true,
    });
    expect(createError).toBeNull();
    const userId = created.user!.id;

    try {
      const { data } = await admin.auth.admin.generateLink({ type: 'recovery', email });
      const link = `/auth/callback?token_hash=${data.properties!.hashed_token}&type=recovery`;

      await page.goto(link);
      await expect(page).toHaveURL(/\/reset-password$/);

      await chooseNewPassword(page, 'new-local-password');
      await expect(page).toHaveURL((url) => url.pathname === '/');

      // Same link again, signed out: rejected.
      await page.context().clearCookies();
      await page.goto(link);
      await expect(page).toHaveURL(/\/login\?error=link_invalid$/);

      // The new password signs in.
      await page.locator('#login-email').fill(email);
      await page.locator('#login-password').fill('new-local-password');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page).toHaveURL((url) => url.pathname === '/');
    } finally {
      await admin.auth.admin.deleteUser(userId);
    }
  });

  test('an invite link leads to /reset-password to choose a first password', async ({ page }) => {
    const admin = localAdmin();
    const { data, error } = await admin.auth.admin.generateLink({
      type: 'invite',
      email: uniqueEmail('invite'),
    });
    expect(error).toBeNull();
    const userId = data.user!.id;

    try {
      await page.goto(`/auth/callback?token_hash=${data.properties!.hashed_token}&type=invite`);
      await expect(page).toHaveURL(/\/reset-password$/);

      await chooseNewPassword(page, 'first-local-password');
      await expect(page).toHaveURL((url) => url.pathname === '/');
      await expect(page.getByText('Pending approval')).toBeVisible();
    } finally {
      await admin.auth.admin.deleteUser(userId);
    }
  });
});

// This app owns the shared project's Site URL. Links whose redirectTo is not
// allowlisted, and dashboard invites, arrive as /?token_hash=…&type=….
test.describe('Email links on the Site URL (/)', () => {
  test('are handed to /auth/callback and verified', async ({ page }) => {
    const { data } = await localAdmin().auth.admin.generateLink({
      type: 'magiclink',
      email: 'e2e-pending@example.test',
    });

    await page.goto(`/?token_hash=${data.properties!.hashed_token}&type=magiclink`);

    await expect(page).toHaveURL((url) => url.pathname === '/' && url.search === '');
    await expect(page.getByText('Pending approval')).toBeVisible();
  });

  test('an invalid one ends on the fixed message', async ({ page }) => {
    await page.goto('/?token_hash=not-a-real-token&type=invite');

    await expect(page).toHaveURL(/\/login\?error=link_invalid$/);
    await expect(page.getByText(LINK_INVALID)).toBeVisible();
  });
});
