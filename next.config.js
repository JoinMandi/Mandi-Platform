/** @type {import('next').NextConfig} */

const isDev = process.env.NODE_ENV !== "production";

// The public site's doctor form posts to the app (NEXT_PUBLIC_APP_ORIGIN), so
// the browser must be allowed to connect there. An origin only, never a path.
const appOrigin = (() => {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_ORIGIN ?? "");
    return url.protocol === "https:" || isDev ? url.origin : "";
  } catch {
    return "";
  }
})();

// Content-Security-Policy. script/style use 'unsafe-inline' because Next's
// App Router injects inline bootstrap scripts and we don't run a nonce yet.
// ponytail: 'unsafe-inline' script-src — upgrade to nonce-based CSP (middleware
// sets a per-request nonce) if inline-script XSS becomes a real concern.
// Dev additionally needs 'unsafe-eval' + ws: for HMR.
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  // Paystack: the /join/pay server action redirects to its hosted checkout
  // (Stage 3a). Without JS that is a form POST followed by a redirect there.
  "form-action 'self' https://checkout.paystack.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  `connect-src 'self'${appOrigin ? ` ${appOrigin}` : ""}${isDev ? " ws:" : ""}`,
  "upgrade-insecure-requests",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

const nextConfig = {
  reactStrictMode: true,
  output: "standalone",
  poweredByHeader: false,
  images: { unoptimized: true },
  experimental: {
    // pg opens sockets/native bindings that should not be bundled.
    serverComponentsExternalPackages: ["pg"],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Stage 7a: her doctor's private link. Never cached, never indexed, and
      // the token never leaves in a Referer header. Listed after the
      // site-wide headers so its Referrer-Policy wins.
      {
        source: "/d/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  // The pre-v4 prototype pages are gone (the Phase 1 doctor summary and its
  // outcome form, and the 28 November check-in click-through). Old links and
  // emails land on her home instead of a 404. Check-ins return in Stage 9.
  async redirects() {
    return [
      { source: "/my-journey/doctor-summary/:path*", destination: "/my-journey", permanent: true },
      { source: "/check-in/:path*", destination: "/my-journey", permanent: true },
      // Stage 7a retired the old doctor pages: her doctor lives at /my-journey/doctor.
      { source: "/my-doctor/:path*", destination: "/my-journey/doctor", permanent: true },
      { source: "/my-appointment", destination: "/my-journey/doctor", permanent: true },
      { source: "/see-sooner", destination: "/my-journey/doctor/sooner", permanent: true },
    ];
  },
};

module.exports = nextConfig;
