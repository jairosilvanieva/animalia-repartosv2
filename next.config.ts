import type { NextConfig } from "next";

// El backend es el mismo de la app actual. En desarrollo Next le reenvía /api.
const API_URL = process.env.API_URL ?? "http://localhost:3000";

const nextConfig: NextConfig = {
  // Que el navegador guarde logos y tarjetas: un día fijo, y después las refresca de fondo.
  async headers() {
    const cache = [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }];
    return ["/inicio/:file*", "/logo-animalia.webp", "/logo-horizontal.png"].map((source) => ({ source, headers: cache }));
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
