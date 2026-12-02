import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Screenshots of the user guide (/ayuda), hosted on Vercel Blob (see scripts/help-upload.mts).
    remotePatterns: [
      {
        protocol: "https",
        hostname: "3wrnzgxj1eldzphx.public.blob.vercel-storage.com",
        port: "",
        pathname: "/ayuda/**",
        search: "",
      },
    ],
  },
};

export default nextConfig;
