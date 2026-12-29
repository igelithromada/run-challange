import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dolní Lhota v pohybu",
    short_name: "Dolní Lhota v pohybu",
    description: "Běžecká a pohybová výzva Dolní Lhota",
    id: "/",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#194652",
    theme_color: "#17364b",
    lang: "cs",
    icons: [
      ...([192, 512] as const).flatMap(size =>
        (["any", "maskable"] as const).map(purpose => ({
          src: `/install/${process.env.NEXT_PUBLIC_CREST_VERSION}/${size === 192 ? (purpose === "maskable" ? "crest-192.png" : "launch-192.png") : purpose === "maskable" ? "launch-maskable.png" : "launch.png"}`,
          sizes: `${size}x${size}`, type: "image/png", purpose,
        }))
      ),
    ]
  };
}
