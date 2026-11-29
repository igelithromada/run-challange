const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const crestVersion = createHash("sha256").update(readFileSync(require.resolve("./public/lhota-icon.svg"))).digest("hex").slice(0, 12);

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_CREST_VERSION: crestVersion },
  serverExternalPackages: ["firebase-admin"],
};

module.exports = nextConfig;
