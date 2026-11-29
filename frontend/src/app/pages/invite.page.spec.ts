import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../core/api.service';
import { SessionService } from '../core/session.service';
import { InvitePage } from './invite.page';

const token = 't'.repeat(43);

describe('InvitePage', () => {
  it('carrega o convite com o token ligado pela rota', async () => {
    const get = vi.fn().mockResolvedValue({
      householdName: 'Casa',
      expiresAt: '2026-11-30T12:00:00Z',
      usesLeft: 5,
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { get, post: vi.fn() } },
        { provide: SessionService, useValue: { profile: () => null, load: vi.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(InvitePage);
    fixture.componentRef.setInput('token', token);
    fixture.detectChanges();

    await vi.waitFor(() => expect(get).toHaveBeenCalledWith(`/api/invites/${token}`));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Casa');
  });

  it('não sai da família quando o convite aponta para ela mesma', async () => {
    const post = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ApiService,
          useValue: {
            post,
            get: vi.fn().mockResolvedValue({
              householdId: 'h1',
              householdName: 'Minha família',
              expiresAt: '2026-11-30T12:00:00Z',
              usesLeft: 5,
            }),
          },
        },
        {
          provide: SessionService,
          useValue: {
            profile: () => ({ household: { id: 'h1', name: 'Minha família' } }),
            load: vi.fn(),
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(InvitePage);
    fixture.componentRef.setInput('token', token);
    fixture.detectChanges();

    await vi.waitFor(() => expect(fixture.nativeElement.textContent).toContain('já está nesta família'));
    expect(post).not.toHaveBeenCalled();
  });
});
