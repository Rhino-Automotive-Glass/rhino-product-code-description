// Legacy email-link route, from before /auth/callback. It runs the same
// package handler, so links sent before the migration still work, including
// token_hash links this route used to reject. Remove it once no unexpired link
// can point here (see LEGACY_EMAIL_LINK_ROUTES in proxy.ts).
import { createAuthCallbackHandler } from '@rhino-automotive-glass/auth-ui/server'
import { createClient } from '@/app/lib/supabase/server'

export const GET = createAuthCallbackHandler({ createClient })
