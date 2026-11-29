import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { RealtimeService } from './realtime.service';

function service(): RealtimeService {
  TestBed.configureTestingModule({
    providers: [{ provide: AuthService, useValue: { token: async () => 'token' } }],
  });
  return TestBed.inject(RealtimeService);
}

function stream(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

async function read(service: RealtimeService, body: ReadableStream<Uint8Array>): Promise<void> {
  const target = service as unknown as {
    read(body: ReadableStream<Uint8Array>): Promise<void>;
  };
  await target.read(body);
}

describe('RealtimeService SSE', () => {
  it('reconhece event:change sem espaço, como o Spring envia', async () => {
    const realtime = service();
    await read(
      realtime,
      stream('event:ready\ndata:{}\n\n', 'event:change\ndata:{"type":"item_created"}\n\n'),
    );

    expect(realtime.tick()).toBe(1);
  });

  it('reconhece evento dividido entre dois pedaços do stream', async () => {
    const realtime = service();
    await read(realtime, stream('event:cha', 'nge\ndata:{"type":"item_updated"}\n\n'));

    expect(realtime.tick()).toBe(1);
  });

  it('ignora heartbeat e evento ready', async () => {
    const realtime = service();
    await read(realtime, stream(':ping\n\n', 'event:ready\ndata:{}\n\n'));

    expect(realtime.tick()).toBe(0);
  });

  it('não abre duas conexões quando start é chamado duas vezes', async () => {
    const fetchMock = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const realtime = service();
    realtime.start();
    realtime.start();
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    realtime.stop();
    vi.unstubAllGlobals();
  });
});
