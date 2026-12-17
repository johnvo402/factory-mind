import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist';
import { authInterceptor } from '../../core/auth/auth.interceptor';
import { AuthService } from '../../core/auth/auth.service';
import { DocumentViewerComponent } from './document-viewer.component';
import { PdfDocumentService } from './pdf-document.service';

describe('DocumentViewerComponent', () => {
  let fixture: ComponentFixture<DocumentViewerComponent>;
  let http: HttpTestingController;
  let loader: jasmine.SpyObj<PdfDocumentService>;
  let task: PDFDocumentLoadingTask;
  let document: PDFDocumentProxy;
  let destroy: jasmine.Spy;
  let revoked: jasmine.Spy;

  beforeEach(async () => {
    destroy = jasmine.createSpy('destroy').and.resolveTo();
    document = {
      numPages: 10,
      getPage: jasmine.createSpy('getPage').and.callFake(async () => ({
        getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
        render: () => ({ promise: Promise.resolve(), cancel: () => undefined }),
      })),
    } as unknown as PDFDocumentProxy;
    task = { promise: Promise.resolve(document), destroy } as unknown as PDFDocumentLoadingTask;
    loader = jasmine.createSpyObj<PdfDocumentService>('PdfDocumentService', ['load']);
    loader.load.and.resolveTo(task);
    await TestBed.configureTestingModule({
      imports: [DocumentViewerComponent],
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { accessToken: () => 'test-access-token' } },
        { provide: PdfDocumentService, useValue: loader },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    spyOn(URL, 'createObjectURL').and.returnValue('blob:http://localhost/preview');
    revoked = spyOn(URL, 'revokeObjectURL');
    fixture = TestBed.createComponent(DocumentViewerComponent);
    fixture.componentRef.setInput('documentId', 'doc-1');
    fixture.componentRef.setInput('documentTitle', 'Safety SOP');
    fixture.componentRef.setInput('fileName', 'safety.pdf');
    fixture.componentRef.setInput('pageNumber', 8);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    http.verify();
  });

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('fetches authenticated bytes and renders the cited page without exposing the token', async () => {
    expect(fixture.nativeElement.textContent).toContain('Đang tải tài liệu');
    const request = http.expectOne('/api/documents/doc-1/content');
    expect(request.request.responseType).toBe('blob');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-access-token');
    request.flush(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
    await settle();

    const element = fixture.nativeElement as HTMLElement;
    expect(document.getPage).toHaveBeenCalledWith(8);
    expect(element.querySelector('canvas')?.getAttribute('aria-label')).toContain('Trang 8');
    expect(element.querySelector<HTMLCanvasElement>('canvas')!.width).toBeGreaterThan(0);
    expect(element.querySelector('a')?.getAttribute('download')).toBe('safety.pdf');
    expect(element.innerHTML).not.toContain('test-access-token');
    fixture.destroy();
    expect(revoked).toHaveBeenCalledOnceWith('blob:http://localhost/preview');
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('navigates pages, clamps invalid cited pages and zooms', async () => {
    fixture.componentRef.setInput('pageNumber', 999);
    fixture.detectChanges();
    http.match('/api/documents/doc-1/content').filter((request) => !request.cancelled)[0]
      .flush(new Blob(['%PDF-1.7']));
    await settle();
    const element = fixture.nativeElement as HTMLElement;
    const input = element.querySelector<HTMLInputElement>('[aria-label="Trang PDF"]')!;
    expect(input.value).toBe('10');
    expect(Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent === 'Trang sau')?.disabled).toBeTrue();
    input.value = '2';
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(document.getPage).toHaveBeenCalledWith(2);
    element.querySelector<HTMLButtonElement>('[aria-label="Phóng to"]')!.click();
    await settle();
    expect(element.textContent).toContain('125%');
  });

  it('discards the previous preview and cancels a pending read when destroyed', async () => {
    http.expectOne('/api/documents/doc-1/content').flush(new Blob(['%PDF-1.7']));
    await settle();
    fixture.componentRef.setInput('documentId', 'doc-2');
    fixture.detectChanges();
    expect(revoked).toHaveBeenCalledOnceWith('blob:http://localhost/preview');
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.textContent).toContain('Đang tải tài liệu');
    const pending = http.expectOne('/api/documents/doc-2/content');
    fixture.destroy();
    expect(pending.cancelled).toBeTrue();
  });

  it('destroys a late PDF load after the viewer was closed', async () => {
    let finish!: (value: PDFDocumentLoadingTask) => void;
    loader.load.and.returnValue(new Promise((resolve) => { finish = resolve; }));
    http.expectOne('/api/documents/doc-1/content').flush(new Blob(['%PDF-1.7']));
    fixture.destroy();
    finish(task);
    await Promise.resolve();
    expect(destroy).toHaveBeenCalledTimes(1);
    expect(document.getPage).not.toHaveBeenCalled();
  });

  it('shows a safe storage error and allows retry', async () => {
    http.expectOne('/api/documents/doc-1/content').flush(new Blob(['private error detail']), {
      status: 503, statusText: 'Service Unavailable',
    });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Không thể mở tài liệu');
    expect(element.textContent).not.toContain('private error detail');
    Array.from(element.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Thử lại'))!.click();
    fixture.detectChanges();
    http.expectOne('/api/documents/doc-1/content').flush(new Blob(['%PDF-1.7']));
    await settle();
    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(document.getPage).toHaveBeenCalledWith(8);
  });

  it('keeps a download fallback when parsing the original PDF fails', async () => {
    loader.load.and.rejectWith(new Error('Invalid PDF'));
    http.expectOne('/api/documents/doc-1/content').flush(new Blob(['%PDF-invalid']));
    await settle();
    expect(fixture.nativeElement.textContent).toContain('Không thể đọc PDF');
    expect(fixture.nativeElement.querySelector('a')?.textContent).toContain('Tải file PDF');
  });

  it('reports inaccessible documents without loading PDF.js', () => {
    http.expectOne('/api/documents/doc-1/content').flush(new Blob(), {
      status: 404, statusText: 'Not Found',
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Không tìm thấy tài liệu');
    expect(loader.load).not.toHaveBeenCalled();
  });
});
