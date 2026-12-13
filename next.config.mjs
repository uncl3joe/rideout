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
  webpack: (config) => {
    // Markdown-Dateien als Text einbauen: die CHANGELOG.md wird so beim Build
    // Teil des Codes, und der Bot postet genau den Stand, der live ist.
    config.module.rules.push({ test: /\.md$/i, type: 'asset/source' });
    return config;
  },
};
export default nextConfig;
