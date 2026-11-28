import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@whiskeysockets/baileys", "ws", "qrcode"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
