import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The old rhino-product-code-description.vercel.app address sends every page to the same path on
  // code.app.rhinoautoglass.mx, in the shared zone where one sign-in
  // covers every Rhino app. /api/* stays served here: a CORS preflight cannot
  // follow a redirect. Temporary (307), so browsers don't cache it for good.
  async redirects() {
    return [
      {
        source: '/:path((?!api/).*)',
        has: [{ type: 'host', value: 'rhino-product-code-description\\.vercel\\.app' }],
        destination: 'https://code.app.rhinoautoglass.mx/:path*',
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/login',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-store, max-age=0, must-revalidate',
          },
        ],
      },
      {
        source: '/signup',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-store, max-age=0, must-revalidate',
          },
        ],
      },
      {
        source: '/auth/callback',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-store, max-age=0, must-revalidate',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
