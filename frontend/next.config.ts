import type { NextConfig } from "next";

// Derive basePath at build time from env injected by CI (or local default)
const derivedBasePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "export",
  basePath: derivedBasePath,
  assetPrefix: derivedBasePath || undefined,
  images: { unoptimized: true },
  trailingSlash: true,
  experimental: {
    turbo: {
      rules: {},
    },
  },
};

export default nextConfig;

