import { Injectable, signal } from '@angular/core';

export type NoticeTone = 'info' | 'error';

export interface NoticeAction {
  label: string;
  run: () => void;
}

export interface Notice {
  id: number;
  text: string;
  tone: NoticeTone;
  action?: NoticeAction;
}

const INFO_MS = 6000;
const ERROR_MS = 8000;

/** Aviso curto no rodapé da tela. Fica acima da barra de abas no celular. */
@Injectable({ providedIn: 'root' })
export class NoticeService {
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly state = signal<Notice | null>(null);

  readonly current = this.state.asReadonly();

  info(text: string, action?: NoticeAction): void {
    this.show(text, 'info', action);
  }

  error(text: string): void {
    this.show(text, 'error');
  }

  dismiss(): void {
    this.clearTimer();
    this.state.set(null);
  }

  private show(text: string, tone: NoticeTone, action?: NoticeAction): void {
    this.clearTimer();
    const notice: Notice = { id: ++this.seq, text, tone, action };
    this.state.set(notice);
    this.timer = setTimeout(
      () => {
        if (this.state()?.id === notice.id) {
          this.state.set(null);
        }
      },
      tone === 'error' ? ERROR_MS : INFO_MS,
    );
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
