import type { Area } from "react-easy-crop";

export async function cropAvatar(file: File, area: Area): Promise<File> {
  const image = await createImageBitmap(file);
  try {
    const size = Math.max(1, Math.min(512, Math.round(area.width), Math.round(area.height)));
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Avatar canvas is unavailable");
    context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, size, size);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Avatar encoding failed"))),
        "image/webp",
        0.9,
      );
    });
    return new File([blob], "avatar.webp", { type: blob.type });
  } finally {
    image.close();
  }
}
