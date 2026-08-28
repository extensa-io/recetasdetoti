/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['mongodb'],
  // The `eslint` key is gone in Next 16, along with `next lint`: `next build` no
  // longer lints at all, so there is nothing left to opt out of. The intent it
  // carried (a stray warning must never block a Vercel deploy) is now the
  // default, and lint is enforced in .githooks/pre-push instead.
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
