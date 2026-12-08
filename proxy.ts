import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getAuthRedirect, updateAuthSession } from '@rhino-automotive-glass/auth-ui/server'

// Email-link routes from before /auth/callback. Both now run the package's
// callback handler, so links already sent keep working. Remove them, and this
// list, once no unexpired links can point there.
const LEGACY_EMAIL_LINK_ROUTES = new Set(['/api/auth/callback', '/api/auth/confirm'])

const apiCorsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
}

function unauthorizedApiResponseWithSessionCookies(sessionResponse: NextResponse) {
  const response = NextResponse.json(
    { error: 'Unauthorized' },
    {
      status: 401,
      headers: apiCorsHeaders,
    }
  )

  sessionResponse.cookies.getAll().forEach((cookie) => {
    response.cookies.set(cookie)
  })

  return response
}

/** A valid `Authorization: Bearer <access token>` (cross-origin API calls). */
async function hasValidBearerToken(request: NextRequest) {
  const authHeader = request.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) return false

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  )
  const { data, error } = await supabase.auth.getUser(authHeader.substring(7))
  return !error && Boolean(data.user)
}

export default async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl

  // This app owns the shared project's Site URL. Supabase sends an email link
  // there when the requested redirectTo is not on the Redirect URL allowlist,
  // or when there is none (invites sent from the dashboard), so the link
  // arrives as /?token_hash=…&type=…. Hand it to the callback, which verifies it.
  if (pathname === '/' && searchParams.has('token_hash') && searchParams.has('type')) {
    const callbackUrl = request.nextUrl.clone()
    callbackUrl.pathname = '/auth/callback'
    return NextResponse.redirect(callbackUrl)
  }

  const session = await updateAuthSession(request, {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL!,
    supabaseKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  })

  const isApiRoute = pathname.startsWith('/api/')

  if (isApiRoute && request.method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 204,
      headers: apiCorsHeaders,
    })
  }

  // Email links arrive before the user has a session.
  if (LEGACY_EMAIL_LINK_ROUTES.has(pathname)) {
    return session.response
  }

  // API routes: a session cookie or a Bearer token, otherwise 401 (no redirect).
  if (isApiRoute) {
    if (session.claims || (await hasValidBearerToken(request))) {
      return session.response
    }

    return unauthorizedApiResponseWithSessionCookies(session.response)
  }

  // Pages: guest-only (/login, /signup, /forgot-password), open (/auth/*,
  // /reset-password) and protected (everything else), from the package.
  return getAuthRedirect(request, session) ?? session.response
}

export const config = {
  matcher: [
    // Static images excluded: the AuthLayout background must load signed out.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
}
