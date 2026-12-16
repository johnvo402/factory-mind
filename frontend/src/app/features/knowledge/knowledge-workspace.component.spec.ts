import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Subject } from 'rxjs';
import { KnowledgeApiService } from './knowledge-api.service';
import { KnowledgeDocument, KnowledgeSearchResult } from './knowledge.models';
import { KnowledgeStore } from './knowledge.store';
import { KnowledgeWorkspaceComponent } from './knowledge-workspace.component';
import { DocumentViewerComponent } from './document-viewer.component';

describe('KnowledgeWorkspaceComponent document preview', () => {
  const document: KnowledgeDocument = {
    id: 'doc-1',
    title: 'Safety SOP',
    fileName: 'safety.pdf',
    contentType: 'application/pdf',
    size: 1200,
    status: 'failed',
    pageCount: 0,
    chunkCount: 0,
    processingError: 'Embedding failed',
    createdAt: '2026-12-17',
    processedAt: null,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [KnowledgeWorkspaceComponent],
      providers: [
        { provide: KnowledgeApiService, useValue: { getContent: () => new Subject<Blob>() } },
        {
          provide: KnowledgeStore,
          useValue: {
            documents: signal([document]),
            results: signal<KnowledgeSearchResult[]>([
              {
                documentId: 'doc-1',
                documentTitle: 'Safety SOP',
                fileName: 'safety.pdf',
                chunkId: 'chunk-1',
                pageNumber: 3,
                content: 'Stop the machine.',
                score: 0.9,
              },
            ]),
            isLoading: signal(false),
            error: signal(''),
            message: signal(''),
            load: jasmine.createSpy().and.resolveTo(),
          },
        },
      ],
    }).compileComponents();
  });

  it('allows opening the original file even when processing failed', () => {
    const fixture = TestBed.createComponent(KnowledgeWorkspaceComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[aria-label="Xem file Safety SOP"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')?.textContent).toContain('safety.pdf');
    fixture.nativeElement.querySelector('[aria-label="Đóng xem tài liệu"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    fixture.destroy();
  });

  it('passes the referenced page from a search result to the viewer', () => {
    const fixture = TestBed.createComponent(KnowledgeWorkspaceComponent);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.view-result').click();
    fixture.detectChanges();
    const viewer = fixture.debugElement.query(By.directive(DocumentViewerComponent)).componentInstance as DocumentViewerComponent;
    expect(viewer.pageNumber()).toBe(3);
    fixture.destroy();
  });
});
