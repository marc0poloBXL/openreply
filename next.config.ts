import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  turbopack: {
    root: process.cwd(),
  },
  // The gated /api/shop/download route reads files from the private store/
  // directory at runtime; include them in the serverless bundle on Vercel.
  outputFileTracingIncludes: {
    "/api/shop/download": ["./store/**/*"],
  },
};

export default nextConfig;
