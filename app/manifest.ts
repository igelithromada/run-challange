import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dolní Lhota v pohybu",
    short_name: "Dolní Lhota v pohybu",
    description: "Běžecká a pohybová výzva Dolní Lhota",
    start_url: "/",
    display: "standalone",
    background_color: "#194652",
    theme_color: "#17364b",
    lang: "cs",
    icons: [
      { src: `/lhota-icon-192.png?v=${process.env.NEXT_PUBLIC_CREST_VERSION}`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `/lhota-launch-512.png?v=${process.env.NEXT_PUBLIC_CREST_VERSION}`, sizes: "512x512", type: "image/png", purpose: "any" },
    ]
  };
}
