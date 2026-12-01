import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  turbopack: { root: process.cwd() },
  // the default logo is read from disk when rendering PR and invoice PDFs (the invoice page emails one)
  outputFileTracingIncludes: {
    "/api/requests/[id]/pdf": ["./public/brand/**"],
    "/api/invoices/[id]/pdf": ["./public/brand/**"],
    "/invoices/[id]": ["./public/brand/**"],
  },
  serverExternalPackages: ["@react-pdf/renderer", "exceljs", "bcryptjs", "nodemailer"],
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
