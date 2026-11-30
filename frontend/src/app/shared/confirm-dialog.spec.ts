import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { ConfirmService } from '../core/confirm.service';
import { ConfirmDialogComponent } from './confirm-dialog';

describe('ConfirmDialogComponent', () => {
  it('abre o diálogo ao perguntar e resolve a resposta', async () => {
    const fixture = TestBed.createComponent(ConfirmDialogComponent);
    const confirms = TestBed.inject(ConfirmService);

    fixture.detectChanges();
    const dialog = fixture.nativeElement.querySelector('dialog') as HTMLDialogElement;
    expect(dialog.hasAttribute('open')).toBe(false);

    const answer = confirms.ask({ title: 'Remover item?', confirmLabel: 'Remover' });
    fixture.detectChanges();
    expect(dialog.hasAttribute('open')).toBe(true);

    confirms.settle(true);
    await expect(answer).resolves.toBe(true);
    fixture.detectChanges();
    expect(dialog.hasAttribute('open')).toBe(false);
  });

  it('cancela com falso', async () => {
    const fixture = TestBed.createComponent(ConfirmDialogComponent);
    const confirms = TestBed.inject(ConfirmService);
    fixture.detectChanges();

    const answer = confirms.ask({ title: 'Sair da família?', danger: true });
    fixture.detectChanges();
    confirms.settle(false);

    await expect(answer).resolves.toBe(false);
  });
});
