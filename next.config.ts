import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactCompiler: true,
  // Standalone only for the Docker image (its build stage sets NEXT_OUTPUT), so
  // `pnpm start` and local builds keep the default output.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
};

export default nextConfig;
