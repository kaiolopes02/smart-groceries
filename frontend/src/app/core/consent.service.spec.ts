import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { ConsentService, missingConsents } from './consent.service';
import { PRIVACY_VERSION, TERMS_VERSION } from './legal';
import { Consent } from './models';

function consent(type: string, version: string, revokedAt: string | null = null): Consent {
  return { id: type, type, version, accepted: true, at: '2026-12-04T00:00:00Z', revokedAt };
}

describe('missingConsents', () => {
  it('requires both documents when nothing was accepted', () => {
    expect(missingConsents([])).toEqual(['TERMS_OF_USE', 'PRIVACY_POLICY']);
  });

  it('accepts current versions of both documents', () => {
    const list = [
      consent('TERMS_OF_USE', TERMS_VERSION),
      consent('PRIVACY_POLICY', PRIVACY_VERSION),
    ];
    expect(missingConsents(list)).toEqual([]);
  });

  it('reopens when a document version changes', () => {
    const list = [consent('TERMS_OF_USE', '1.0'), consent('PRIVACY_POLICY', PRIVACY_VERSION)];
    expect(missingConsents(list)).toEqual(['TERMS_OF_USE']);
  });

  it('ignores revoked or rejected records', () => {
    const list = [
      consent('TERMS_OF_USE', TERMS_VERSION, '2026-12-04T01:00:00Z'),
      { ...consent('PRIVACY_POLICY', PRIVACY_VERSION), accepted: false },
    ];
    expect(missingConsents(list)).toEqual(['TERMS_OF_USE', 'PRIVACY_POLICY']);
  });
});

describe('ConsentService.requireAcceptance', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('reabre o gate com os dois documentos quando o servidor exige aceite', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiService, useValue: { get: vi.fn(), post: vi.fn() } },
        { provide: AuthService, useValue: { user: () => ({ uid: 'u1' }) } },
      ],
    });
    const service = TestBed.inject(ConsentService);

    expect(service.required()).toBe(false);
    service.requireAcceptance();

    expect(service.required()).toBe(true);
    expect(service.ready()).toBe(false);
    expect(service.documents()).toEqual(['TERMS_OF_USE', 'PRIVACY_POLICY']);
  });
});
