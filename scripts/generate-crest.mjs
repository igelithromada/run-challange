import sharp from "sharp";
const source = new URL("../public/lhota-icon.svg", import.meta.url);
for (const [name, size] of [["lhota-apple-touch.png", 180], ["lhota-icon-192.png", 192], ["lhota-icon-512.png", 512]]) {
  await sharp(source.pathname, { density: 192 }).resize(size, size).png().toFile(new URL("../public/" + name, import.meta.url).pathname);
}
