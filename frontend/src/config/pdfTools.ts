export interface PdfToolDef {
  id: string;
  name: string;
  category: string;
  multiFile?: boolean;
  filterMode?: "pdf" | "image" | "all";
  needsPages?: boolean;
  needsPassword?: boolean;
  needsRotate?: boolean;
  needsCrop?: boolean;
  needsWatermark?: boolean;
  needsSign?: boolean;
  needsCompress?: boolean;
  needsOcr?: boolean;
  needsUrl?: boolean;
  needsImageExport?: boolean;
  needsRedact?: boolean;
}

export const PDF_TOOLS: PdfToolDef[] = [
  // Organize
  { id: "Organize PDF", name: "Organize PDF", category: "pdf_organize", multiFile: true, filterMode: "pdf", needsPages: true },
  { id: "Merge PDF", name: "Merge PDF", category: "pdf_organize", multiFile: true, filterMode: "pdf" },
  { id: "Split PDF", name: "Split PDF", category: "pdf_organize", filterMode: "pdf", needsPages: true },
  { id: "Extract Pages", name: "Extract Pages", category: "pdf_organize", filterMode: "pdf", needsPages: true },
  { id: "Remove Pages", name: "Remove Pages", category: "pdf_organize", filterMode: "pdf", needsPages: true },

  // Edit
  { id: "Rotate PDF", name: "Rotate PDF", category: "pdf_edit", filterMode: "pdf", needsPages: true, needsRotate: true },
  { id: "Crop PDF", name: "Crop PDF", category: "pdf_edit", filterMode: "pdf", needsPages: true, needsCrop: true },
  { id: "Watermark", name: "Watermark", category: "pdf_edit", filterMode: "pdf", needsWatermark: true },
  { id: "Page Numbers", name: "Page Numbers", category: "pdf_edit", filterMode: "pdf", needsWatermark: true },

  // Optimize
  { id: "Compress PDF", name: "Compress PDF", category: "pdf_optimize", filterMode: "pdf", needsCompress: true },
  { id: "Repair PDF", name: "Repair PDF", category: "pdf_optimize", filterMode: "pdf" },
  { id: "OCR PDF", name: "OCR PDF", category: "pdf_optimize", filterMode: "pdf", needsOcr: true },

  // Convert to PDF
  { id: "JPG to PDF", name: "Images to PDF", category: "pdf_to", multiFile: true, filterMode: "image" },
  { id: "Scan to PDF", name: "Scan to PDF", category: "pdf_to", multiFile: true, filterMode: "image" },
  { id: "Word to PDF", name: "Word to PDF", category: "pdf_to", filterMode: "all" },
  { id: "PowerPoint to PDF", name: "PowerPoint to PDF", category: "pdf_to", filterMode: "all" },
  { id: "Excel to PDF", name: "Excel to PDF", category: "pdf_to", filterMode: "all" },
  { id: "HTML to PDF", name: "HTML / URL to PDF", category: "pdf_to", needsUrl: true },

  // Convert from PDF
  { id: "PDF to JPG", name: "PDF to Images", category: "pdf_from", filterMode: "pdf", needsImageExport: true },
  { id: "PDF to Word", name: "PDF to Word (.docx)", category: "pdf_from", filterMode: "pdf" },
  { id: "PDF to Excel", name: "PDF to Excel (.xlsx)", category: "pdf_from", filterMode: "pdf" },
  { id: "PDF to PowerPoint", name: "PDF to PowerPoint (.pptx)", category: "pdf_from", filterMode: "pdf" },
  { id: "PDF to Markdown", name: "PDF to Markdown", category: "pdf_from", filterMode: "pdf" },
  { id: "PDF to PDF/A", name: "PDF to PDF/A", category: "pdf_from", filterMode: "pdf" },

  // Security
  { id: "Protect PDF", name: "Protect PDF", category: "pdf_security", filterMode: "pdf", needsPassword: true },
  { id: "Unlock PDF", name: "Unlock PDF", category: "pdf_security", filterMode: "pdf", needsPassword: true },
  { id: "Sign PDF", name: "Sign PDF", category: "pdf_security", filterMode: "pdf", needsSign: true },
  { id: "Redact PDF", name: "Redact PDF", category: "pdf_security", filterMode: "pdf", needsRedact: true },
  { id: "Compare PDF", name: "Compare PDFs", category: "pdf_security", multiFile: true, filterMode: "pdf" },

  // Intelligence
  { id: "AI Summarizer", name: "AI Summarizer", category: "pdf_intelligence", filterMode: "pdf" },
  { id: "Translate PDF", name: "Translate PDF", category: "pdf_intelligence", filterMode: "pdf" },
];

export function getPdfToolsForCategory(category: string): PdfToolDef[] {
  const list = PDF_TOOLS.filter((t) => t.category === category);
  return list.length > 0 ? list : PDF_TOOLS;
}
