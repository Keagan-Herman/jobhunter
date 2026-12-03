import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // unpdf uses a dynamic import of its bundled pdfjs that webpack can't tree-shake correctly.
  // @libsql/client ships a native module. All of these must stay as Node requires, not get bundled.
  serverExternalPackages: ['unpdf', 'pdfjs-dist', '@libsql/client', 'libsql'],
};

export default nextConfig;
