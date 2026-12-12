/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Screenshots werden (verkleinert) an eine Server-Action geschickt.
    serverActions: { bodySizeLimit: '6mb' },
    // Discord-Connector: das MCP-SDK nicht mitbundlen, sondern zur Laufzeit aus
    // node_modules laden. In Next 14 heisst diese Option noch
    // serverComponentsExternalPackages (ab Next 15: serverExternalPackages).
    serverComponentsExternalPackages: ['@modelcontextprotocol/sdk'],
  },
};
export default nextConfig;
