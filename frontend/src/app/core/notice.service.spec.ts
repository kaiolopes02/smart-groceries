import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoticeService } from './notice.service';

describe('NoticeService', () => {
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('mostra aviso e some sozinho', () => {
    vi.useFakeTimers();
    const notices = TestBed.inject(NoticeService);

    notices.info('Salvo.');
    expect(notices.current()?.text).toBe('Salvo.');
    expect(notices.current()?.tone).toBe('info');

    vi.advanceTimersByTime(6000);
    expect(notices.current()).toBeNull();
  });

  it('erro usa tom de alerta', () => {
    const notices = TestBed.inject(NoticeService);
    notices.error('Sem conexão.');
    expect(notices.current()?.tone).toBe('error');
  });

  it('mantém a ação para desfazer', () => {
    const notices = TestBed.inject(NoticeService);
    const run = vi.fn();

    notices.info('Lista atualizada.', { label: 'Desfazer', run });
    expect(notices.current()?.action?.label).toBe('Desfazer');
    notices.current()?.action?.run();
    expect(run).toHaveBeenCalledOnce();
  });

  it('um aviso novo substitui o anterior', () => {
    const notices = TestBed.inject(NoticeService);
    notices.info('Primeiro.');
    notices.info('Segundo.');
    expect(notices.current()?.text).toBe('Segundo.');
  });
});
