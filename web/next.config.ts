import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: ['@scamcase/shared'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
