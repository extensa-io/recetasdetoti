/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  serverExternalPackages: ['mongodb'],
  experimental: {
    // Workaround for React 19 + next-auth v4 compatibility issue
    // Skip static generation for error pages to avoid context issues
    staticGenerationRetryCount: 0,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;