import type { NextConfig } from "next";

function normalizeBasePath(value: string | undefined): string {
  if (!value) return "";
  return `/${value.replace(/^\/+|\/+$/g, "")}`.replace(/^\/$/, "");
}

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
  output: "export",
  basePath: normalizeBasePath(process.env.NEXT_PUBLIC_BASE_PATH),
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: [
    "*.ngrok-free.app",
    "*.ngrok.app",
    "*.ngrok.dev",
    "*.ngrok.io",
  ],
};

export default nextConfig;
