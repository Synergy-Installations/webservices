import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin(
  "../../packages/frontend/shared/internationalization/src/i18n/request.ts"
);

/**
 * On every answer, also on files. What pages may load and who may show them
 * inside depends on the address: see src/middleware.ts. That browsers only
 * come back with https, Vercel says itself for every domain.
 */
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Other websites learn where somebody comes from, not which project.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    // The PV-Konfigurator asks for the place; nothing uses the others.
    key: "Permissions-Policy",
    value:
      "geolocation=(self), camera=(), microphone=(), usb=(), serial=(), bluetooth=()",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  transpilePackages: [
    "@com.synergy/frontend-ui",
    "@com.synergy/frontend-backend-dashboard",
  ],
};

export default withNextIntl(nextConfig);
