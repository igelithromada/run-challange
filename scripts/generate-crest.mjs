import { mkdir, copyFile } from "node:fs/promises";
import config from "../next.config.js";
import sharp from "sharp";
const source = new URL("../public/lhota-brand.svg", import.meta.url);

// Android may choose a larger manifest image for the system splash screen.
const launchCrest = await sharp(source.pathname, { density: 192 }).resize(406, 292, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#194652" } })
  .composite([
    { input: launchCrest, left: 53, top: 62 },
    { input: new URL("./launch-wordmark.svg", import.meta.url).pathname, left: 0, top: 365 },
  ])
  .png().toFile(new URL("../public/lhota-launch-512.png", import.meta.url).pathname);

const icons = new URL("../public/install/" + config.env.NEXT_PUBLIC_CREST_VERSION + "/", import.meta.url);
await mkdir(icons, { recursive: true });
await copyFile(new URL("../public/lhota-launch-512.png", import.meta.url), new URL("launch.png", icons));
// Keep lettering inside Android's circular mask safe area.
const safeLaunch = await sharp(new URL("launch.png", icons).pathname).resize(352, 352).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#194652" } })
  .composite([{ input: safeLaunch, gravity: "centre" }]).png()
  .toFile(new URL("launch-maskable.png", icons).pathname);

const master = new URL("launch-maskable.png", icons);
for (const [size, legacyName] of [[180, "lhota-apple-touch.png"], [192, "lhota-icon-192.png"], [512, "lhota-icon-512.png"]]) {
  const icon = new URL("crest-" + size + ".png", icons);
  await sharp(master.pathname).resize(size, size).png().toFile(icon.pathname);
  await copyFile(icon, new URL("../public/" + legacyName, import.meta.url));
}
