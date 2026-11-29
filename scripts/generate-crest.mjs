import sharp from "sharp";
const source = new URL("../public/lhota-icon.svg", import.meta.url);
for (const [name, size] of [["lhota-apple-touch.png", 180], ["lhota-icon-192.png", 192], ["lhota-icon-512.png", 512]]) {
  await sharp(source.pathname, { density: 192 }).resize(size, size).png().toFile(new URL("../public/" + name, import.meta.url).pathname);
}

// Android may choose a larger manifest image for the system splash screen.
const launchCrest = await sharp(source.pathname, { density: 192 }).resize(324, 324).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: "#194652" } })
  .composite([
    { input: launchCrest, left: 94, top: 62 },
    { input: new URL("./launch-wordmark.svg", import.meta.url).pathname, left: 0, top: 365 },
  ])
  .png().toFile(new URL("../public/lhota-launch-512.png", import.meta.url).pathname);
