/** @type {import('next').NextConfig} */
const backendInternalUrl = (process.env.BACKEND_INTERNAL_URL || "")
  .trim()
  .replace(/\/+$/, "");

const isProduction = process.env.NODE_ENV === "production";

function buildConnectSrc() {
  const sources = new Set(["'self'"]);
  const publicApiUrl = (process.env.NEXT_PUBLIC_API_URL || "").trim();
  if (/^https?:\/\//i.test(publicApiUrl)) {
    try {
      sources.add(new URL(publicApiUrl).origin);
    } catch {
      // ignore invalid URL
    }
  } else if (!isProduction) {
    sources.add("http://localhost:4000");
    sources.add("http://127.0.0.1:4000");
  }
  // Allow HTTPS presigned object storage transfers in production
  if (isProduction) {
    sources.add("https:");
  } else {
    sources.add("http:");
    sources.add("https:");
    sources.add("ws:");
  }
  return Array.from(sources).join(" ");
}

function buildContentSecurityPolicy() {
  const scriptSrc = isProduction
    ? "'self' 'unsafe-inline'"
    : "'self' 'unsafe-inline' 'unsafe-eval'";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    `connect-src ${buildConnectSrc()}`,
    "media-src 'self' https://*.cloudflarestream.com https://iframe.videodelivery.net blob:",
    "frame-src 'self' https://*.cloudflarestream.com https://iframe.videodelivery.net https://www.youtube-nocookie.com https://player.vimeo.com https://www.loom.com",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

const nextConfig = {
  poweredByHeader: false,
  async rewrites() {
    if (!backendInternalUrl) return [];
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendInternalUrl}/api/v1/:path*`,
      },
    ];
  },
  async headers() {
    const securityHeaders = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Content-Security-Policy", value: buildContentSecurityPolicy() },
      ...(isProduction
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=31536000; includeSubDomains",
            },
          ]
        : []),
    ];

    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
