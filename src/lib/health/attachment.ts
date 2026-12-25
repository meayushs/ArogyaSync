/** Prepares a chosen file for the upload safety check, in the browser: validates it and shrinks it to a small WebP copy (JPEG fallback). */
import { IMAGE_MAX_SIDE, IMAGE_QUALITY, MAX_IMAGE_BYTES, MAX_PAGES, MAX_TOTAL_BYTES, PDF_TYPE, PHOTO_MAX_BYTES, PHOTO_MAX_SIDE, fileProblem, photoProblem, type UploadPayload } from "./moderation";

/** A file that cannot be uploaded; the message is written for the person who chose it. */
export class UploadError extends Error {}

const PDF_MAX_SIDE = 1200;

function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new UploadError("The file could not be read. Choose it again."));
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ""));
    reader.readAsDataURL(blob);
  });
}

/** Draws the picture onto a white page no larger than `maxSide`, and lowers size and quality until it fits the budget. */
async function toCompressed(source: CanvasImageSource, width: number, height: number, maxSide: number, budget: number): Promise<string> {
  let side = maxSide;
  let quality = IMAGE_QUALITY;
  for (let attempt = 0; attempt < 6; attempt++) {
    const scale = Math.min(1, side / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new UploadError("This browser cannot prepare images for upload.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    let blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
    if (!blob || blob.type !== "image/webp") blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) throw new UploadError("The image could not be prepared. Try another photo.");
    if (blob.size <= budget) return base64Of(blob);
    side = Math.round(side * 0.8);
    quality = Math.max(0.5, quality - 0.08);
  }
  throw new UploadError("That image is still too large after shrinking. Try a smaller photo.");
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; done: () => void }> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, done: () => bitmap.close() };
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, done: () => URL.revokeObjectURL(url) };
    } catch {
      URL.revokeObjectURL(url);
      throw new UploadError("That image could not be opened. It may be damaged; choose another one.");
    }
  }
}

/**
 * The small copy that is sent for checking: a photo becomes one compressed image of at most 1400px, a PDF becomes its first pages.
 * Throws UploadError with a plain message when the file is not allowed or cannot be read.
 */
export async function prepareUpload(file: File): Promise<UploadPayload> {
  const problem = fileProblem(file);
  if (problem) throw new UploadError(problem);
  const head = await base64Of(file.slice(0, 16));
  const images: string[] = [];
  if (file.type === PDF_TYPE) {
    const { openPdf } = await import("./report-reader");
    let pdf;
    try {
      pdf = await openPdf(file);
    } catch {
      throw new UploadError("That PDF could not be opened. It may be damaged or password-protected.");
    }
    const pages = Math.min(pdf.numPages, MAX_PAGES);
    const budget = Math.min(MAX_IMAGE_BYTES, Math.floor(MAX_TOTAL_BYTES / pages));
    for (let n = 1; n <= pages; n++) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, PDF_MAX_SIDE / Math.max(base.width, base.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new UploadError("This browser cannot prepare PDFs for upload.");
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      images.push(await toCompressed(canvas, canvas.width, canvas.height, PDF_MAX_SIDE, budget));
    }
  } else {
    const picture = await decode(file);
    try {
      images.push(await toCompressed(picture.source, picture.width, picture.height, IMAGE_MAX_SIDE, MAX_IMAGE_BYTES));
    } finally {
      picture.done();
    }
  }
  return { name: file.name.slice(0, 200), mime: file.type, size: file.size, head, images };
}

/**
 * The profile photo that is sent, checked and kept: the middle square of the picture as one compressed image of at most 800px.
 * Throws UploadError with a plain message when the file is not an allowed image or cannot be read.
 */
export async function preparePhoto(file: File): Promise<UploadPayload> {
  const problem = photoProblem(file);
  if (problem) throw new UploadError(problem);
  const head = await base64Of(file.slice(0, 16));
  const picture = await decode(file);
  try {
    const square = Math.min(picture.width, picture.height);
    const side = Math.max(1, Math.min(square, PHOTO_MAX_SIDE));
    const canvas = document.createElement("canvas");
    canvas.width = side;
    canvas.height = side;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new UploadError("This browser cannot prepare images for upload.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(picture.source, (picture.width - square) / 2, (picture.height - square) / 2, square, square, 0, 0, side, side);
    const image = await toCompressed(canvas, side, side, PHOTO_MAX_SIDE, PHOTO_MAX_BYTES);
    return { name: file.name.slice(0, 200), mime: file.type, size: file.size, head, images: [image] };
  } finally {
    picture.done();
  }
}
