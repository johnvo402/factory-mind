import { Injectable } from '@angular/core';
import type { PDFDocumentLoadingTask } from 'pdfjs-dist';

@Injectable({ providedIn: 'root' })
export class PdfDocumentService {
  async load(content: Blob): Promise<PDFDocumentLoadingTask> {
    const [pdf, data] = await Promise.all([import('pdfjs-dist'), content.arrayBuffer()]);
    pdf.GlobalWorkerOptions.workerSrc = `/assets/pdfjs/build/pdf.worker.min.mjs?v=${pdf.version}`;
    return pdf.getDocument({
      data: new Uint8Array(data),
      cMapUrl: '/assets/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/assets/pdfjs/standard_fonts/',
      wasmUrl: '/assets/pdfjs/wasm/',
      iccUrl: '/assets/pdfjs/iccs/',
      enableXfa: false,
    });
  }
}
