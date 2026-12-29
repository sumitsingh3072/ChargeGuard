import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  /** The browser only talks to this site, so the session cookie stays on one address. Read when the site is built. */
  rewrites: async () => [{ source: "/api/:path*", destination: `${(process.env.API_URL || "http://localhost:8000").replace(/\/$/, "")}/:path*` }],
};

export default nextConfig;
