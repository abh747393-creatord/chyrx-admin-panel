/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        // Live BlueMap is served from the VPS on port 8100, which is
        // blocked on many networks (and an http:// iframe on our HTTPS
        // site is mixed-content-blocked). Proxy it through our own
        // HTTPS origin so the map loads everywhere.
        source: "/bluemap/:path*",
        destination: "http://80.225.200.239:8100/:path*",
      },
    ];
  },
};

module.exports = nextConfig;
