import type { NextConfig } from "next";
import path from "path";

// Derive basePath at build time from env injected by CI (or local default)
const envBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || "").trim();
const derivedBasePath = envBasePath.length > 0 ? envBasePath : undefined;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "export",
  basePath: derivedBasePath,
  assetPrefix: derivedBasePath,
  images: { unoptimized: true },
  trailingSlash: true,
  outputFileTracingRoot: path.resolve(__dirname, ".."),
};

export default nextConfig;

