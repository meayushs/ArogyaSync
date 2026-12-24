/** Reads the text of a lab report from an image or a PDF, entirely in the browser. */

type Progress = (pct: number) => void;

const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

/** Opens a PDF with the reader that runs in the browser. */
export async function openPdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  const { default: workerUrl } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
}

async function ocr(image: File | HTMLCanvasElement, onProgress: Progress, from: number, to: number) {
  const { recognize } = await import("tesseract.js");
  const result = await recognize(image, "eng", {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress(from + m.progress * (to - from));
    },
  });
  return result.data.text;
}

async function readPdf(file: File, onProgress: Progress) {
  const pdf = await openPdf(file);
  const pages = Math.min(pdf.numPages, 12);
  onProgress(12);

  // Text layer first: group fragments that share a baseline into one line, left to right.
  const lines: string[] = [];
  for (let n = 1; n <= pages; n++) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    const rows = new Map<number, { x: number; str: string }[]>();
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const y = Math.round((item.transform[5] as number) / 3);
      const row = rows.get(y) ?? [];
      row.push({ x: item.transform[4] as number, str: item.str });
      rows.set(y, row);
    }
    for (const y of [...rows.keys()].sort((a, b) => b - a)) {
      lines.push((rows.get(y) ?? []).sort((a, b) => a.x - b.x).map((c) => c.str).join("  "));
    }
    onProgress(12 + (n / pages) * 40);
  }
  const text = lines.join("\n");
  if (text.replace(/\s/g, "").length >= 40 * pages) {
    onProgress(98);
    return text;
  }

  // Scanned PDF: no usable text layer, so render each page and read it as an image.
  const scanned: string[] = [];
  const limit = Math.min(pages, 4);
  for (let n = 1; n <= limit; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const from = 52 + ((n - 1) / limit) * 46;
    scanned.push(await ocr(canvas, onProgress, from, from + 46 / limit));
  }
  return scanned.join("\n");
}

export async function readReportText(file: File, onProgress: Progress): Promise<string> {
  onProgress(4);
  if (isPdf(file)) return readPdf(file, onProgress);
  onProgress(12);
  return ocr(file, onProgress, 20, 98);
}
