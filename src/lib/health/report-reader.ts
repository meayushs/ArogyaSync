/** Reads the text and normalized [0, 1] bounding-box provenance of a lab report in the browser. */
import { normalizeBox, type OcrLine } from "./ocr-boxes";

type Progress = (pct: number) => void;

export interface ReportExtraction {
  text: string;
  lines: OcrLine[];
  pageCount: number;
  previewImageUrl?: string;
}

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Opens a PDF with the reader that runs in the browser. */
export async function openPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
}

async function renderPdfPageCanvas(pdf: Awaited<ReturnType<typeof openPdf>>, pageNum: number, scale = 1.6) {
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is not available");
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return { canvas, width: viewport.width, height: viewport.height };
}

async function ocrWithLines(
  image: File | HTMLCanvasElement,
  page: number,
  onProgress: Progress,
  from: number,
  to: number,
): Promise<{ text: string; lines: OcrLine[]; width: number; height: number }> {
  const { recognize } = await import("tesseract.js");
  const result = await recognize(image, "eng", {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(from + m.progress * (to - from));
    },
  });
  let width = image instanceof HTMLCanvasElement ? image.width : 0;
  let height = image instanceof HTMLCanvasElement ? image.height : 0;
  if (!(image instanceof HTMLCanvasElement)) {
    const bmp = await createImageBitmap(image).catch(() => null);
    if (bmp) {
      width = bmp.width;
      height = bmp.height;
      bmp.close();
    }
  }
  const rawLines = ((result.data as unknown as { lines?: Array<{ text?: string; bbox?: { x0: number; y0: number; x1: number; y1: number } }> }).lines ?? []);
  const lines: OcrLine[] = [];
  if (width > 0 && height > 0) {
    for (const ln of rawLines) {
      if (!ln.text?.trim() || !ln.bbox) continue;
      const box = normalizeBox(
        { page, x0: ln.bbox.x0, y0: ln.bbox.y0, x1: ln.bbox.x1, y1: ln.bbox.y1, matchedText: ln.text },
        width,
        height,
      );
      if (box) lines.push({ page, text: ln.text.trim(), x: box.x, y: box.y, w: box.w, h: box.h });
    }
  }
  return { text: result.data.text, lines, width, height };
}

async function readPdfWithLines(file: File, onProgress: Progress): Promise<ReportExtraction> {
  const pdf = await openPdf(file);
  const pages = Math.min(pdf.numPages, 12);
  onProgress(12);

  // Text layer first: group fragments sharing a baseline and normalize coordinates against viewport.
  const textLines: string[] = [];
  const boxedLines: OcrLine[] = [];
  for (let n = 1; n <= pages; n++) {
    const page = await pdf.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const rows = new Map<number, { x0: number; x1: number; y0: number; y1: number; str: string }[]>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const t = item.transform as number[];
      const x = t[4] ?? 0;
      const yPdf = t[5] ?? 0;
      const hPdf = Math.max(8, (item as { height?: number }).height || Math.abs(t[3] ?? 10) || 10);
      const wPdf = Math.max(4, (item as { width?: number }).width || item.str.length * 5);
      const rowKey = Math.round(yPdf / 3);
      const list = rows.get(rowKey) ?? [];
      list.push({
        x0: x,
        x1: x + wPdf,
        // Convert PDF bottom-left origin to top-left origin.
        y0: Math.max(0, vp.height - yPdf - hPdf),
        y1: Math.min(vp.height, vp.height - yPdf + 2),
        str: item.str,
      });
      rows.set(rowKey, list);
    }
    for (const rk of [...rows.keys()].sort((a, b) => b - a)) {
      const cells = (rows.get(rk) ?? []).sort((a, b) => a.x0 - b.x0);
      const lineStr = cells.map((c) => c.str).join("  ");
      textLines.push(lineStr);
      const x0 = Math.min(...cells.map((c) => c.x0));
      const x1 = Math.max(...cells.map((c) => c.x1));
      const y0 = Math.min(...cells.map((c) => c.y0));
      const y1 = Math.max(...cells.map((c) => c.y1));
      const box = normalizeBox({ page: n, x0, y0, x1, y1, matchedText: lineStr }, vp.width, vp.height);
      if (box) boxedLines.push({ page: n, text: lineStr, x: box.x, y: box.y, w: box.w, h: box.h });
    }
    onProgress(12 + (n / pages) * 40);
  }
  const text = textLines.join("\n");
  if (text.replace(/\s/g, "").length >= 40 * pages) {
    let previewImageUrl: string | undefined;
    try {
      const first = await renderPdfPageCanvas(pdf, 1, 1.4);
      previewImageUrl = first.canvas.toDataURL("image/jpeg", 0.85);
    } catch {
      // Preview image optional.
    }
    onProgress(98);
    return { text, lines: boxedLines, pageCount: pages, ...(previewImageUrl ? { previewImageUrl } : {}) };
  }

  // Scanned PDF: render pages as canvases and run OCR with bounding boxes.
  const scannedText: string[] = [];
  const scannedLines: OcrLine[] = [];
  let previewImageUrl: string | undefined;
  const limit = Math.min(pages, 4);
  for (let n = 1; n <= limit; n++) {
    const rendered = await renderPdfPageCanvas(pdf, n, 2);
    if (n === 1) {
      previewImageUrl = rendered.canvas.toDataURL("image/jpeg", 0.85);
    }
    const from = 52 + ((n - 1) / limit) * 46;
    const out = await ocrWithLines(rendered.canvas, n, onProgress, from, from + 46 / limit);
    scannedText.push(out.text);
    scannedLines.push(...out.lines);
  }
  return {
    text: scannedText.join("\n"),
    lines: scannedLines,
    pageCount: limit,
    ...(previewImageUrl ? { previewImageUrl } : {}),
  };
}

export async function readReportWithProvenance(file: File, onProgress: Progress): Promise<ReportExtraction> {
  onProgress(4);
  if (isPdf(file)) return readPdfWithLines(file, onProgress);
  onProgress(12);
  const out = await ocrWithLines(file, 1, onProgress, 20, 98);
  return { text: out.text, lines: out.lines, pageCount: 1 };
}

export async function readReportText(file: File, onProgress: Progress): Promise<string> {
  const result = await readReportWithProvenance(file, onProgress);
  return result.text;
}
