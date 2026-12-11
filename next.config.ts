import type { NextConfig } from "next";

const isHttpsDeployment =
  process.env.NODE_ENV === "production" && process.env.VERCEL === "1";
const isNonIndexable =
  process.env.VERCEL_ENV === "preview" ||
  process.env.ALLOW_STAGING_ENV === "1" ||
  process.env.NEXT_PUBLIC_SITE_NOINDEX === "true" ||
  Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("tvfrwnwplifgwlysxkot"));

const cspReportOnlyDirectives = [
  "default-src 'self'",
  // 'unsafe-inline' is required by Next.js App Router inline hydration scripts and Tailwind/Next style tags
  // when static routes do not inject per-request nonces. Evaluated before enforcing CSP in Step 10+.
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co https://res.cloudinary.com",
  "media-src 'self' blob: https://*.supabase.co https://res.cloudinary.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://api.cloudinary.com",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const baseSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: cspReportOnlyDirectives,
  },
  ...(isHttpsDeployment
    ? [
      {
        key: "Strict-Transport-Security",
        value: "max-age=31536000; includeSubDomains",
      },
    ]
    : []),
  ...(isNonIndexable
    ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
    : []),
];

const nextConfig: NextConfig = {
  serverExternalPackages: ["cloudinary"],
  images: {
    qualities: [75, 80],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: baseSecurityHeaders,
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
      {
        source: "/auth/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/case-studies",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/case-studies/case-study-01",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/case-studies/case-study-02",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/case-studies/case-study-03",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/case-studies/case-study-04",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/case-studies/case-study-05",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/case-studies/case-study-06",
        destination: "/work",
        permanent: true,
      },
      {
        source: "/case-studies/:slug",
        destination: "/work/:slug",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
