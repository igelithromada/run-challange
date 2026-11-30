const { readFileSync } = require("node:fs");
const { createHash } = require("node:crypto");
const crestHash = createHash("sha256");
for (const file of ["./public/lhota-brand.svg", "./scripts/launch-wordmark.svg", "./scripts/generate-crest.mjs"]) {
  crestHash.update(readFileSync(require.resolve(file)));
}
const crestVersion = crestHash.digest("hex").slice(0, 12);

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: { NEXT_PUBLIC_CREST_VERSION: crestVersion },
  serverExternalPackages: ["firebase-admin"],
};

module.exports = nextConfig;
