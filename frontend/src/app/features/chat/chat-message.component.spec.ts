import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { KnowledgeApiService } from '../knowledge/knowledge-api.service';
import { DocumentViewerComponent } from '../knowledge/document-viewer.component';
import { By } from '@angular/platform-browser';
import { ChatMessageComponent } from './chat-message.component';
import { ChatMessage } from './chat.models';

describe('ChatMessageComponent', () => {
  it('opens the referenced source page directly from a citation', async () => {
    const getContent = jasmine.createSpy('getContent').and.returnValue(new Subject<Blob>());
    await TestBed.configureTestingModule({
      imports: [ChatMessageComponent],
      providers: [{ provide: KnowledgeApiService, useValue: { getContent } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChatMessageComponent);
    fixture.componentRef.setInput('message', {
      id: 'assistant-source',
      role: 'assistant',
      content: 'Safety instructions [S1].',
      createdAt: '2026-12-17',
      businessEvidence: [],
      citations: [
        {
          referenceNumber: 1,
          documentId: 'doc-1',
          chunkId: 'chunk-1',
          documentTitle: 'Safety SOP',
          fileName: 'safety.pdf',
          pageNumber: 8,
          excerpt: 'Stop the machine.',
          score: 0.9,
        },
      ],
    } satisfies ChatMessage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector('details')!.open = true;
    element.querySelector<HTMLButtonElement>('.view-source')!.click();
    fixture.detectChanges();
    expect(getContent).toHaveBeenCalledOnceWith('doc-1');
    const viewer = fixture.debugElement.query(By.directive(DocumentViewerComponent)).componentInstance as DocumentViewerComponent;
    expect(viewer.documentId()).toBe('doc-1');
    expect(viewer.pageNumber()).toBe(8);
    fixture.destroy();
  });

  it('renders sanitized Markdown and persisted citation evidence', async () => {
    await TestBed.configureTestingModule({
      imports: [ChatMessageComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChatMessageComponent);
    const message: ChatMessage = {
      id: 'assistant-1',
      role: 'assistant',
      content:
        '**Safe answer** ' +
        '<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" onerror="alert(1)"> ' +
        '[S1].',
      createdAt: '2026-08-01T00:00:00Z',
      businessEvidence: [
        {
          referenceNumber: 1,
          entityId: 'machine-1',
          entityType: 'machine',
          title: 'MC-01 - Cutter',
          detail: 'status=available',
        },
      ],
      citations: [
        {
          referenceNumber: 1,
          documentId: 'document-1',
          chunkId: 'chunk-1',
          documentTitle: 'Safety manual',
          fileName: 'safety.pdf',
          pageNumber: 8,
          excerpt: 'Wear protective equipment.',
          score: 0.94,
        },
      ],
    };
    fixture.componentRef.setInput('message', message);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.markdown strong')?.textContent).toBe('Safe answer');
    expect(element.querySelector('.markdown')?.innerHTML).not.toContain('onerror');
    expect(element.querySelector('.citation summary')?.textContent).toContain('Safety manual');
    expect(element.querySelector('.citation p')?.textContent).toContain('protective equipment');
    expect(element.querySelector('.evidence-card header')?.textContent).toContain('MC-01');
    expect(element.querySelector('.evidence-card p')?.textContent).toContain(
      'Trạng thái: Sẵn sàng',
    );
    expect(element.querySelector('.evidence-card p')?.textContent).not.toContain(
      'status=available',
    );
  });

  it('uses readable labels for manufacturing execution evidence', async () => {
    await TestBed.configureTestingModule({
      imports: [ChatMessageComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(ChatMessageComponent);
    fixture.componentRef.setInput('message', {
      id: 'assistant-2',
      role: 'assistant',
      content: 'PO-001 đang ở Painting [B1].',
      createdAt: '2026-09-06T00:00:00Z',
      citations: [],
      businessEvidence: [
        {
          referenceNumber: 1,
          entityId: 'operation-1',
          entityType: 'production_operation',
          title: 'PO-001 / 20 Painting',
          detail: 'Status: in_progress.',
        },
      ],
    } satisfies ChatMessage);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.evidence-card header')?.textContent).toContain(
      'Công đoạn sản xuất',
    );
  });
});
