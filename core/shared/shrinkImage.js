// Phone photos are 3-5 MB at 4000 px wide - far more than any screen shows.
// Before uploading, a photo is scaled down (longest side 1600 px) and saved
// as WebP (JPEG where the browser can't), usually 150-400 KB, so the
// dashboard and the online store load fast. GIFs, SVGs and photos that are
// already small are uploaded untouched, as is anything that fails to decode.
const MAX_SIDE = 1600;
const QUALITY = 0.82;

export async function shrinkImage(file) {
  if (typeof window === "undefined" || !file?.type?.startsWith("image/")) return file;
  if (/gif|svg/.test(file.type) || file.size < 250 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();
    const toBlob = (type) => new Promise((r) => canvas.toBlob(r, type, QUALITY));
    let blob = await toBlob("image/webp");
    let ext = "webp";
    if (!blob || blob.type !== "image/webp") {
      blob = await toBlob("image/jpeg");
      ext = "jpg";
    }
    if (!blob || blob.size >= file.size) return file;
    const name = (file.name || "photo").replace(/\.[^.]+$/, "") + "." + ext;
    return new File([blob], name, { type: blob.type });
  } catch {
    return file;
  }
}
