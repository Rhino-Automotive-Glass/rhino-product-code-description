Update Val 5 
This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Authentication

Sign-in, sign-up, password reset and password change come from
[`@rhino-automotive-glass/auth-ui`](https://github.com/Rhino-Automotive-Glass/rhino-auth-ui),
the same package as the other Rhino apps. It is published on GitHub Packages, so
installing needs a token with `read:packages`:

```bash
export NPM_TOKEN=$(gh auth token)   # gh auth refresh -h github.com -s read:packages
npm install
```

CI passes the workflow's own `GITHUB_TOKEN` as `NPM_TOKEN` (with
`packages: read`), so it needs no secret. Vercel builds read `NPM_TOKEN` from
the team's shared environment variable, which is linked to this project for
Production and Preview. Without a token, `npm ci` fails with a 401 from
npm.pkg.github.com.

| Route | What it does |
| --- | --- |
| `/login`, `/signup`, `/forgot-password` | Signed-out pages; signed-in users go to `/` |
| `/reset-password` | Choose a new password after a recovery or invite link |
| `/auth/callback` | Every email link (`?token_hash=…&type=…`) lands here and is verified |
| `/account/password` | Change password (user menu) |
| `/?token_hash=…` | This app is the shared Supabase project's Site URL. Links that fall back to it are forwarded to `/auth/callback` (`proxy.ts`) |

Roles stay in this app: a self-signed-up account has no role and is shown as
"Pending approval" until an administrator assigns one in rhino-access.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Database Backups

This project ships a backup/restore system for the Supabase PostgreSQL
database, built on `pg_dump` / `pg_restore`.

- `scripts/backup-db.sh` — creates a compressed, restorable backup.
- `scripts/restore-db.sh` — restores a backup (latest by default).
- Backups are written to `backups/YYYY-MM-DD/backup_YYYY-MM-DD_HHMMSS.dump`.
- The `backups/` directory is git-ignored (only `.gitkeep` is tracked) so dumps
  never land in version control.
- The nightly GitHub Actions backup is **encrypted** before upload (see
  "Encrypted backups" below): this repository is public, and so are its
  workflow artifacts.

### 1. Install the PostgreSQL CLI tools

The scripts need `pg_dump` and `pg_restore` on your `PATH`.

**macOS (Homebrew):**

```bash
brew install libpq
brew link --force libpq   # exposes pg_dump / pg_restore on PATH
```

(Or `brew install postgresql@16` for the full server + client.)

**Ubuntu / Debian:**

```bash
sudo apt-get update
sudo apt-get install -y postgresql-client
```

**Verify:**

```bash
pg_dump --version
pg_restore --version
```

> Tip: keep the client major version >= your Supabase Postgres major version.

### 2. Configure credentials

Copy the example env file and fill in the database URL — no secrets live in
the scripts:

```bash
cp .env.example .env.local
```

Set `SUPABASE_DB_URL` in `.env.local`. Find it in the Supabase dashboard via
the **Connect** button → **Connection string** → **URI**, and copy the
**Session pooler** string:

```
SUPABASE_DB_URL=postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:5432/postgres
```

Which connection string to use:

| Option | Port | Use for backups? |
| --- | --- | --- |
| **Session pooler** | `5432` | **Yes.** IPv4, works with `pg_dump`/`pg_restore`, works from GitHub Actions. |
| Direct connection (`db.[PROJECT-REF].supabase.co`) | `5432` | Only from IPv6-capable networks or with the IPv4 add-on. GitHub Actions runners are IPv4-only, so it fails there. |
| Transaction pooler | `6543` | **No.** `pg_dump` does not work through transaction pooling. |

`[PASSWORD]` is the database password, not your Supabase login. If it contains
`@ : / # ? %`, URL-encode it (e.g. `@` → `%40`) or reset it under
**Project Settings → Database** to a letters-and-digits password.

The scripts read `.env.local` and `.env`, and also accept `SUPABASE_DB_URL`
from the shell environment — which is how CI/cron should provide it. The shell
value wins over both files.

### 3. Run a backup

```bash
npm run db:backup
```

This dumps the entire database — schema, tables, and indexes — in PostgreSQL
custom format (`--format=custom`), compressed, to
`backups/<date>/backup_<date>_<time>.dump`. The script fails fast on any error
and prints progress logs.

### 4. Restore a backup

Restore the most recent backup automatically:

```bash
npm run db:restore
```

Restore a specific file:

```bash
npm run db:restore -- backups/2026-05-14/backup_2026-05-14_142530.dump
```

Restore uses `pg_restore --clean --if-exists`, which **drops and recreates**
existing objects. It is destructive, so it asks for a typed `yes` confirmation
first. In non-interactive environments set `RESTORE_YES=1` to skip the prompt.

### 5. Automate backups

The scripts are non-interactive for backups, so they drop straight into a
scheduler.

**cron (daily at 02:00):**

```cron
0 2 * * * cd /path/to/rhino-product-code-description && SUPABASE_DB_URL='postgresql://...' npm run db:backup >> /var/log/db-backup.log 2>&1
```

**GitHub Actions** — already wired up in
`.github/workflows/db-backup.yml` (daily at 02:00 UTC, plus manual
`workflow_dispatch` runs). It only needs `SUPABASE_DB_URL` stored as a
repository secret under **Settings → Secrets and variables → Actions**. Each
run dumps the database, encrypts the dump (below), uploads only the encrypted
file, checks the security invariants against production, and re-enables its
own schedule (GitHub disables scheduled workflows after 60 days without
repository activity, which stopped the backups from 2026-11-23 to 2026-12-17).

#### Encrypted backups

Anyone signed in to GitHub can download a public repository's workflow
artifacts, and a dump holds every table, `auth.users` included. So the
workflow encrypts each dump with [age](https://age-encryption.org) to the
public key in `.github/db-backup-recipients.txt`, deletes the plaintext, and
fails before uploading if any unencrypted file is left. Until 2026-12-17 the
artifacts were plaintext; those were deleted and the sessions they held were
revoked.

The private key is **not** in GitHub. It was created on the maintainer's
machine at `~/.config/rhino/db-backup-age-key.txt`; keep a copy in the team's
password manager. Without it no backup can be read.

Download and decrypt a backup (age 1.4 or newer: `brew install age`):

```bash
gh run download <run-id> -n db-backup-<run-id> -D backups/
age -d -i ~/.config/rhino/db-backup-age-key.txt \
  -o backups/<date>/backup_<date>_<time>.dump \
  backups/<date>/backup_<date>_<time>.dump.age
npm run db:restore -- backups/<date>/backup_<date>_<time>.dump
```

To change the key: `age-keygen -o new-key.txt`, put its public key
(`age-keygen -y new-key.txt`) in `.github/db-backup-recipients.txt`, and keep
the old private key for the backups made before the change.

### 6. Off-site copies

The scheduled workflow keeps two independent copies:

| Copy | Where | Retention | Setup |
| --- | --- | --- | --- |
| Build artifact (age-encrypted) | GitHub Actions | 30 days | none — always on |
| S3 object | `s3://$AWS_S3_BUCKET/db-backups/` | your bucket policy | optional, see below |

The S3 step is skipped unless `AWS_S3_BUCKET` is set, so the workflow still
succeeds without it (it logs a notice instead). To enable it, add these
repository secrets:

- `AWS_S3_BUCKET` — target bucket name
- `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` — credentials for a user
  restricted to `s3:PutObject` on that bucket
- `AWS_REGION` — e.g. `us-east-1`

> Prefer GitHub's OIDC integration (`aws-actions/configure-aws-credentials`)
> over long-lived access keys if you can — it removes the stored secret.

Note that a backup stored only inside the Supabase project it came from is not
an off-site copy: it shares a blast radius with the thing it protects.

### 7. Lightweight JSON snapshots

When the PostgreSQL client tools are not available, `npm run db:snapshot`
writes a JSON export of the API-reachable tables instead:

```bash
npm run db:snapshot                     # roles, user_roles, product_codes, audit_logs
npm run db:snapshot -- product_codes    # a single table
```

Output: `backups/<date>/snapshot_<timestamp>.json`.

Restore one with:

```bash
npm run db:restore-snapshot                          # latest snapshot
npm run db:restore-snapshot -- path/to/snapshot.json # a specific file
npm run db:restore-snapshot -- --table product_codes # one table only
```

The restore upserts by `id` and asks for a typed `yes` first (`RESTORE_YES=1`
skips the prompt). Both the current multi-table format and the older
`product_codes`-only format are accepted.

**Snapshots are not a substitute for `npm run db:backup`.** They contain table
rows and nothing else — no schema, indexes, constraints, triggers, functions,
or RLS policies, and no `auth.users`. Tables reachable only through
`SECURITY DEFINER` functions cannot be captured at all,
because they are not exposed through the API. Restoring a snapshot also does
not delete rows created since it was taken, so it repairs lost or changed rows
rather than rewinding the table to a point in time.
