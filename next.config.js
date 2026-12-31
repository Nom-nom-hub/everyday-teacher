/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [{ source: "/revision", destination: "/review", permanent: true }]
  },
}

export default nextConfig
