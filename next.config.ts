import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Volver a una sección ya visitada es instantáneo; los datos en vivo se actualizan aparte.
  experimental: { staleTimes: { dynamic: 60, static: 300 }, optimizePackageImports: ["@tabler/icons-react", "lucide-react"] },
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
      },
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
    ],
  },
};

export default nextConfig;
