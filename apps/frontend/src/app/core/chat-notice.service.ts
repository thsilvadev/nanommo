import { Injectable } from '@angular/core';
import { Observable, Subject } from 'rxjs';

export interface ChatNotice { message: string; severity: 'error' | 'success' }

/** Local-only System lines for the idle chat (never sent to the server): red when something failed, plain otherwise. */
@Injectable({ providedIn: 'root' })
export class ChatNoticeService {
  private readonly subject = new Subject<ChatNotice>();
  readonly notices$: Observable<ChatNotice> = this.subject.asObservable();

  error(message: string): void { this.send(message, 'error'); }
  info(message: string): void { this.send(message, 'success'); }

  private send(message: string, severity: ChatNotice['severity']): void { if (message) this.subject.next({ message, severity }); }
}
