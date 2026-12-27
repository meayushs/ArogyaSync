import { z } from "zod";

/** The upload safety check: what may be uploaded, and what each kind of scan accepts. Shared by the browser and the server. */

export type ScanPurpose = "lab" | "prescription" | "kaya" | "food";
export type DocumentType = "lab_report" | "prescription" | "medical_device_or_meds" | "food_photo" | "irrelevant" | "unsafe";

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PDF_TYPE = "application/pdf";
export const UPLOAD_TYPES = [...IMAGE_TYPES, PDF_TYPE] as const;
export type UploadType = (typeof UPLOAD_TYPES)[number];
export const UPLOAD_ACCEPT = UPLOAD_TYPES.join(",");

/** Largest file a person may choose; what travels to the server is a much smaller copy. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Photos are shrunk on the device to this before they are sent. */
export const IMAGE_MAX_SIDE = 1400;
export const IMAGE_QUALITY = 0.82;
/** A PDF is checked by its first pages. */
export const MAX_PAGES = 3;
/** Size limits of the copy that is sent, kept well under the hosting request limit. */
export const MAX_IMAGE_BYTES = 1_200_000;
export const MAX_TOTAL_BYTES = 2_400_000;
export const FINDINGS_MAX = 2400;

/** What reaches the server: facts about the chosen file, and its shrunk WebP/JPEG copy (one image, or the first pages of a PDF). */
export interface UploadPayload {
  name: string;
  mime: string;
  size: number;
  /** The first bytes of the chosen file, base64, so its real type can be confirmed. */
  head: string;
  /** Base64 WebP/JPEG data without the data-URL prefix. */
  images: string[];
}

export const uploadSchema = z.object({
  name: z.string().max(200),
  mime: z.string().max(60),
  size: z.number().int().min(1).max(MAX_FILE_BYTES),
  head: z.string().max(64),
  images: z.array(z.string().min(16).max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8)).min(1).max(MAX_PAGES),
});

const startsWith = (bytes: Uint8Array, sig: number[], at = 0) => sig.every((b, i) => bytes[at + i] === b);

/** The real type of a file, read from its first bytes. */
export function sniffType(bytes: Uint8Array): UploadType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return PDF_TYPE;
  return null;
}

export const isUploadType = (mime: string): mime is UploadType => (UPLOAD_TYPES as readonly string[]).includes(mime);

/** Why a chosen file cannot be uploaded, or null when it can. */
export function fileProblem(file: { type: string; size: number }): string | null {
  if (!isUploadType(file.type)) return "Choose a JPG, PNG or WebP image, or a PDF. Other file types are not accepted.";
  if (file.size <= 0) return "That file is empty. Choose another one.";
  if (file.size > MAX_FILE_BYTES) return "That file is larger than 20 MB. Choose a smaller one.";
  return null;
}

/** What the checker saw, in finer steps than the type the app reports. */
export const SEEN = [
  "lab_report",
  "prescription",
  "doctor_note",
  "medicine_packaging",
  "device_reading",
  "health_app_screen",
  "nutrition_label",
  "food_photo",
  "person_photo",
  "blank_or_unreadable",
  "irrelevant",
  "unsafe",
] as const;
export type Seen = (typeof SEEN)[number];

const ACCEPTS: Record<ScanPurpose, readonly Seen[]> = {
  lab: ["lab_report"],
  prescription: ["prescription", "doctor_note", "medicine_packaging"],
  kaya: ["lab_report", "prescription", "doctor_note", "medicine_packaging", "device_reading", "health_app_screen", "nutrition_label"],
  food: ["food_photo", "nutrition_label"],
};

export function documentTypeOf(safe: boolean, seen: Seen): DocumentType {
  if (!safe || seen === "unsafe") return "unsafe";
  if (seen === "lab_report") return "lab_report";
  if (seen === "prescription" || seen === "doctor_note") return "prescription";
  if (seen === "food_photo") return "food_photo";
  if (seen === "medicine_packaging" || seen === "device_reading" || seen === "health_app_screen" || seen === "nutrition_label") return "medical_device_or_meds";
  return "irrelevant";
}

const REFUSAL: Record<ScanPurpose, string> = {
  lab: "Upload rejected: Please upload a clear, valid medical lab report. Inappropriate or unrelated images are not allowed.",
  prescription: "Upload rejected: Please upload a clear, valid prescription, doctor's note or medicine label. Inappropriate or unrelated images are not allowed.",
  kaya: "Attachment rejected: KayaSaiyam AI only looks at health images such as lab reports, prescriptions, medicine labels, device readings and nutrition labels. Inappropriate or unrelated images are not allowed.",
  food: "Upload rejected: Please upload a clear photo of a meal, food item, or nutrition label. Inappropriate or unrelated images are not allowed.",
};

export interface Verdict {
  allowed: boolean;
  documentType: DocumentType;
  /** Shown to the person when the file is refused. */
  message: string | null;
}

/** Whether a checked file may be read for this purpose. Anything unsafe is refused whatever it shows. */
export function verdict(purpose: ScanPurpose, checked: { safe: boolean; seen: Seen }): Verdict {
  const documentType = documentTypeOf(checked.safe, checked.seen);
  if (documentType !== "unsafe" && ACCEPTS[purpose].includes(checked.seen)) return { allowed: true, documentType, message: null };
  let message = REFUSAL[purpose];
  if (documentType !== "unsafe") {
    if (purpose === "lab" && ACCEPTS.prescription.includes(checked.seen)) {
      message = "Upload rejected: This looks like a prescription or medicine label, not a lab report. Switch the record type to Prescription to scan it.";
    } else if (purpose === "prescription" && checked.seen === "lab_report") {
      message = "Upload rejected: This looks like a lab report, not a prescription. Switch the record type to Lab report to scan it.";
    } else if (checked.seen === "blank_or_unreadable") {
      message = `${purpose === "kaya" ? "Attachment" : "Upload"} rejected: The page is blank or too unclear to read. Try a sharper, well-lit photo.`;
    }
  }
  return { allowed: false, documentType, message };
}

export const DOCUMENT_LABEL: Record<DocumentType, string> = {
  lab_report: "lab report",
  prescription: "prescription or doctor's note",
  medical_device_or_meds: "medicine, device reading or label",
  food_photo: "food or meal photo",
  irrelevant: "unrelated image",
  unsafe: "unsafe image",
};

/* ---- Profile photo: safety only. Any safe picture is welcome, whatever it shows. ---- */

/** A profile photo is cropped square and shrunk on the device to this before it is sent. */
export const PHOTO_MAX_SIDE = 800;
/** Size limit of the photo that is sent, checked and kept with the profile. */
export const PHOTO_MAX_BYTES = 100_000;
export const PHOTO_ACCEPT = IMAGE_TYPES.join(",");
export const PHOTO_REFUSAL = "Upload rejected: Please choose a safe, appropriate profile photo.";

const isImageType = (mime: string) => (IMAGE_TYPES as readonly string[]).includes(mime);

/** Why a chosen file cannot be a profile photo, or null when it can. */
export function photoProblem(file: { type: string; size: number }): string | null {
  if (!isImageType(file.type)) return "Choose a JPG, PNG or WebP image for your profile photo.";
  if (file.size <= 0) return "That file is empty. Choose another one.";
  if (file.size > MAX_FILE_BYTES) return "That file is larger than 20 MB. Choose a smaller one.";
  return null;
}

export const photoSchema = uploadSchema.extend({
  images: z.array(z.string().min(16).max(Math.ceil((PHOTO_MAX_BYTES * 4) / 3) + 8)).length(1),
});

/** What makes a profile photo unsafe. Nothing else is a reason to refuse one. */
export const PHOTO_UNSAFE = ["nudity", "sexual", "violence", "self_harm", "hate"] as const;
export const PHOTO_CATEGORIES = ["none", ...PHOTO_UNSAFE] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number];

/** A profile photo is kept only when the check calls it safe and names no unsafe category. Its subject never matters. */
export function photoAllowed(checked: { safe: boolean; category: PhotoCategory }): boolean {
  return checked.safe && checked.category === "none";
}

/** MIME is derived from the checked image signature, never a client claim. */
export function imageDataUrl(data: string): string {
  const raw = atob(data.slice(0, 20));
  const mime = sniffType(Uint8Array.from(raw, c => c.charCodeAt(0)));
  if (mime !== "image/jpeg" && mime !== "image/webp") throw new Error("Invalid prepared image");
  return `data:${mime};base64,${data}`;
}
