/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1"],
  async redirects() {
    return [{ source: "/revision", destination: "/review", permanent: true }]
  },
}

export default nextConfig
