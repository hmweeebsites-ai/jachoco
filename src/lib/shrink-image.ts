/** Phone photos are often larger than the upload limit, so a big one is resized in the browser first. */
export async function shrinkImage(file: File, maxBytes: number): Promise<File> {
  if (file.size <= maxBytes || !/^image\/(jpeg|png)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
    // A PNG stays a PNG when it fits, so a logo keeps its transparent background.
    let blob = file.type === "image/png" ? await encode("image/png") : null;
    if (!blob || blob.size > maxBytes) {
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      blob = await encode("image/jpeg");
    }
    if (!blob) return file;
    const ext = blob.type === "image/png" ? "png" : "jpg";
    return new File([blob], `${file.name.replace(/\.\w+$/, "")}.${ext}`, { type: blob.type });
  } catch {
    return file;
  }
}
