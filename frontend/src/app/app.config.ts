import {
  ApplicationConfig,
  isDevMode,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';

import { routes } from './app.routes';
import './core/firebase';

/** A CSP com Trusted Types exige TrustedScriptURL para registrar o service worker. */
interface TrustedTypeFactory {
  createPolicy(
    name: string,
    options: { createScriptURL: (url: string) => string },
  ): { createScriptURL(url: string): unknown };
}

function serviceWorkerScript(): string {
  const factory = (window as unknown as { trustedTypes?: TrustedTypeFactory }).trustedTypes;
  if (!factory) {
    return 'ngsw-worker.js';
  }
  try {
    const policy = factory.createPolicy('ngsw', {
      createScriptURL: (url: string) => url,
    });
    return policy.createScriptURL('ngsw-worker.js') as string;
  } catch {
    return 'ngsw-worker.js';
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch()),
    provideRouter(routes, withComponentInputBinding()),
    provideServiceWorker(serviceWorkerScript(), {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
