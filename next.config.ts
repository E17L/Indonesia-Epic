import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Server-only DB drivers must never be bundled for the client.
  serverExternalPackages: ["postgres"],
};

export default nextConfig;
