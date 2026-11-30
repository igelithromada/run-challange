import { mkdir, copyFile } from "node:fs/promises";
import config from "../next.config.js";
import sharp from "sharp";
const source = new URL("../public/lhota-brand.svg", import.meta.url);

// Use the original crest without lettering in the launcher artwork.
const svg = (await import("node:fs/promises")).readFile;
const artwork = Buffer.from((await svg(source, "utf8")).replace(/<text\b[^>]*>[\s\S]*?<\/text>/g, ""));
const render = async (width, height) => {
  const crest = await sharp(artwork, { density: 192 }).trim().resize(width, height, { fit: "inside" }).png().toBuffer();
  return sharp({ create: { width: 512, height: 512, channels: 4, background: "#194652" } }).composite([{ input: crest, gravity: "centre" }]).png();
};
await (await render(464, 464)).toFile(new URL("../public/lhota-launch-512.png", import.meta.url).pathname);
const icons = new URL("../public/install/" + config.env.NEXT_PUBLIC_CREST_VERSION + "/", import.meta.url);
await mkdir(icons, { recursive: true });
await copyFile(new URL("../public/lhota-launch-512.png", import.meta.url), new URL("launch.png", icons));
// Fit the crest within the Android maskable safe circle.
await (await render(326, 244)).toFile(new URL("launch-maskable.png", icons).pathname);
await sharp(new URL("launch.png", icons).pathname).resize(192, 192).png().toFile(new URL("launch-192.png", icons).pathname);
const master = new URL("launch-maskable.png", icons);
for (const [size, legacyName] of [[180, "lhota-apple-touch.png"], [192, "lhota-icon-192.png"], [512, "lhota-icon-512.png"]]) {
  const icon = new URL("crest-" + size + ".png", icons);
  await sharp(master.pathname).resize(size, size).png().toFile(icon.pathname);
  await copyFile(icon, new URL("../public/" + legacyName, import.meta.url));
}
