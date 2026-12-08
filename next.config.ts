import type { NextConfig } from "next";

const isHttpsDeployment =
  process.env.NODE_ENV === "production" && process.env.VERCEL === "1";
const isVercelPreview = process.env.VERCEL_ENV === "preview";

const baseSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  },
  ...(isHttpsDeployment
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
  ...(isVercelPreview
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
