/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      // The offline service worker must always be re-checked, never served
      // from the browser's HTTP cache, or an update could take days to arrive.
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
    ];
  },
};

export default nextConfig;
