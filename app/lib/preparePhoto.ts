import {PHOTO_LIMITS,type PhotoKind} from "./photoLimits";
/** Resize on the device before upload; the server only receives the smaller photo. */
export function fitPhotoDimensions(width: number, height: number, maxEdge: number = PHOTO_LIMITS.activity.edge) {
  if (!(width > 0 && height > 0)) throw new Error("Fotografii se nepodařilo načíst.");
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function preparePhoto(file: File, kind: PhotoKind = "activity"): Promise<File> {
  if (!file.size) throw new Error("Vybraná fotografie je prázdná.");
  const {edge:maxEdge,bytes:maxBytes}=PHOTO_LIMITS[kind];
  let source: ImageBitmap | HTMLImageElement;
  let dispose = () => {};
  try {
    if (typeof createImageBitmap === "function") {
      try { const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); source = bitmap; dispose = () => bitmap.close(); }
      catch { source = await loadImage(file); }
    } else source = await loadImage(file);
    const originalWidth = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
    const originalHeight = source instanceof HTMLImageElement ? source.naturalHeight : source.height;
    let dimensions = fitPhotoDimensions(originalWidth, originalHeight, maxEdge);
    // Export only pixels so photos never carry original EXIF location metadata.
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Telefon nemohl připravit fotografii. Zkus ji vybrat znovu.");
    const activity = kind === "activity";
    const target = activity ? PHOTO_LIMITS.activity.targetBytes : maxBytes;
    let best: Blob | undefined;
    for (let attempt = 0; attempt < 6; attempt++) {
      if (!attempt || canvas.width !== dimensions.width || canvas.height !== dimensions.height) {
        canvas.width = dimensions.width; canvas.height = dimensions.height;
        context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
      }
      const quality = activity
        ? (attempt === 0 ? .80 : attempt === 1 ? .74 : .68)
        : (attempt === 0 ? .84 : attempt === 1 ? .74 : .65);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Fotografii se nepodařilo zmenšit.")), "image/jpeg", quality));
      if (blob.size > 0 && blob.size <= maxBytes && (!best || blob.size < best.size)) best = blob;
      if (best && best.size <= target) break;
      // Try lower JPEG quality at full resolution before reducing the long edge.
      if (attempt >= (activity ? 2 : 1)) dimensions = fitPhotoDimensions(dimensions.width, dimensions.height, Math.max(kind === "avatar" ? 128 : 320, Math.round(Math.max(dimensions.width, dimensions.height) * .8)));
    }
    if (best) return new File([best], `${file.name.replace(/\.[^.]*$/, "") || "fotografie"}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
    throw new Error("Fotografii se nepodařilo připravit. Zkus ji vybrat znovu.");
  } finally { dispose(); }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file); const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Tento formát fotografie telefon neumí načíst. Vyber fotku ve formátu JPG, PNG nebo WebP.")); };
    image.src = url;
  });
}
