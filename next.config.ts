import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Vercel injects its feedback toolbar (vercel.live) on preview deployments only.
const vercelLive = process.env.VERCEL_ENV === "preview";

// 'unsafe-inline' is required by Next.js inline bootstrap scripts without nonces (static pages);
// 'unsafe-eval' / 'wasm-unsafe-eval' by the MediaPipe hand-tracking runtime used for try-on.
// blob:/data: in connect-src: three.js loads GLTF textures and the HDR environment via fetch().
const csp = [
  "default-src 'self'",
  `script-src 'self' blob: 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://staticimgly.com https://challenges.cloudflare.com${vercelLive ? " https://vercel.live" : ""}`,
  `style-src 'self' 'unsafe-inline'${vercelLive ? " https://vercel.live" : ""}`,
  "img-src 'self' data: blob: https:",
  `font-src 'self' data:${vercelLive ? " https://vercel.live https://assets.vercel.com" : ""}`,
  `connect-src 'self' blob: data: ${supabaseUrl} ${supabaseUrl.replace(/^http/, "ws")} https://cdn.jsdelivr.net https://staticimgly.com https://*.tripo3d.ai https://*.tripo3d.com${vercelLive ? " https://vercel.live wss://ws-us3.pusher.com" : ""}${isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
  "media-src 'self' blob: mediastream:",
  "worker-src 'self' blob:",
  `frame-src https://challenges.cloudflare.com${vercelLive ? " https://vercel.live" : ""}`,
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin", headers: [{ key: "Cache-Control", value: "no-store" }, { key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // Private candidate progress pages: the token is in the URL, so never cache, index or leak it.
      {
        source: "/applications/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
      {
        source: "/email/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/services/manufacturing-analytics",
        destination: "/products/cognafacture",
        permanent: true,
      },
      {
        source: "/products/manufacturing-analytics",
        destination: "/products/cognafacture",
        permanent: true,
      },
      {
        source: "/services/cognafacture",
        destination: "/products/cognafacture",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
