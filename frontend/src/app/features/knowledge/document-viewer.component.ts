import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { DialogFocusDirective } from '../../shared/ui/dialog-focus.directive';
import { UiIconComponent } from '../../shared/ui/ui-icon.component';
import { KnowledgeApiService } from './knowledge-api.service';
import { PdfDocumentService } from './pdf-document.service';

@Component({
  selector: 'app-document-viewer',
  imports: [DialogFocusDirective, UiIconComponent],
  templateUrl: './document-viewer.component.html',
  styleUrl: './document-viewer.component.scss',
})
export class DocumentViewerComponent {
  readonly documentId = input.required<string>();
  readonly documentTitle = input.required<string>();
  readonly fileName = input.required<string>();
  readonly pageNumber = input(1);
  readonly closed = output<void>();

  protected readonly downloadUrl = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly rendering = signal(false);
  protected readonly error = signal('');
  protected readonly currentPage = signal(1);
  protected readonly pageCount = signal(0);
  protected readonly zoom = signal(1);
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('pageCanvas');
  private readonly pdf = signal<PDFDocumentProxy | null>(null);
  private readonly retryVersion = signal(0);
  private readonly api = inject(KnowledgeApiService);
  private readonly pdfService = inject(PdfDocumentService);

  constructor() {
    effect((onCleanup) => {
      const documentId = this.documentId();
      const page = Math.max(1, Math.trunc(this.pageNumber()) || 1);
      this.retryVersion();
      this.pdf.set(null);
      this.downloadUrl.set(null);
      this.loading.set(true);
      this.error.set('');
      this.pageCount.set(0);
      this.zoom.set(1);
      let active = true;
      let objectUrl: string | null = null;
      let loadingTask: PDFDocumentLoadingTask | null = null;
      const request = this.api.getContent(documentId).subscribe({
        next: (content) => {
          objectUrl = URL.createObjectURL(new Blob([content], { type: 'application/pdf' }));
          this.downloadUrl.set(objectUrl);
          void (async () => {
            const task = await this.pdfService.load(content);
            if (!active) {
              await task.destroy();
              return;
            }
            loadingTask = task;
            const document = await task.promise;
            if (active) {
              this.pageCount.set(document.numPages);
              this.currentPage.set(Math.min(page, document.numPages));
              this.pdf.set(document);
              this.loading.set(false);
            }
          })().catch(() => {
            if (active) {
              this.error.set('Không thể đọc PDF này. Bạn có thể tải file để xem bằng ứng dụng khác.');
              this.loading.set(false);
            }
          });
        },
        error: (error: unknown) => {
          this.error.set(
            error instanceof HttpErrorResponse && error.status === 404
              ? 'Không tìm thấy tài liệu hoặc bạn không có quyền truy cập.'
              : 'Không thể mở tài liệu lúc này. Vui lòng thử lại.',
          );
          this.loading.set(false);
        },
      });
      onCleanup(() => {
        active = false;
        request.unsubscribe();
        void loadingTask?.destroy();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      });
    });

    effect((onCleanup) => {
      const pdf = this.pdf();
      const canvas = this.canvas()?.nativeElement;
      const pageNumber = this.currentPage();
      const zoom = this.zoom();
      if (!pdf || !canvas) return;
      let active = true;
      let renderTask: RenderTask | null = null;
      this.rendering.set(true);
      void (async () => {
        const page = await pdf.getPage(pageNumber);
        if (!active) return;
        const natural = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(200, (canvas.parentElement?.clientWidth ?? 800) - 32);
        const fit = Math.min(1.5, availableWidth / natural.width);
        const viewport = page.getViewport({ scale: fit * zoom });
        // Bound canvas allocation for unusually large pages and high DPI screens.
        const ratio = Math.min(window.devicePixelRatio || 1, 2,
          Math.sqrt(16_000_000 / (viewport.width * viewport.height)));
        canvas.width = Math.ceil(viewport.width * ratio);
        canvas.height = Math.ceil(viewport.height * ratio);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        renderTask = page.render({
          canvas,
          viewport,
          transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
        });
        await renderTask.promise;
        if (active) this.rendering.set(false);
      })().catch(() => {
        if (active) {
          this.error.set('Không thể hiển thị trang PDF. Vui lòng thử lại hoặc tải file.');
          this.rendering.set(false);
        }
      });
      onCleanup(() => {
        active = false;
        renderTask?.cancel();
      });
    });
  }

  protected retry(): void {
    this.retryVersion.update((value) => value + 1);
  }

  protected goToPage(page: number): void {
    if (Number.isInteger(page) && page >= 1 && page <= this.pageCount()) {
      this.currentPage.set(page);
    }
  }

  protected changePage(event: Event): void {
    this.goToPage(Number((event.target as HTMLInputElement).value));
    (event.target as HTMLInputElement).value = String(this.currentPage());
  }

  protected changeZoom(change: number): void {
    this.zoom.update((value) => Math.min(2, Math.max(0.5, value + change)));
  }
}
