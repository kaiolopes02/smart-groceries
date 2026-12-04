import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { AuthService } from './auth.service';
import { ConsentService } from './consent.service';
import { SessionService } from './session.service';

/** Espera a sessão anônima, checa o aceite legal e carrega o perfil. */
export const sessionGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const consent = inject(ConsentService);
  const session = inject(SessionService);
  // Nunca deixa a navegação pendurada: 8 s é o teto para a sessão anônima.
  await Promise.race([auth.ready, new Promise((resolve) => setTimeout(resolve, 8000))]);
  await consent.check();
  // Sem aceite o gate assume a tela; não cria nem carrega a família antes disso.
  if (auth.user() && consent.ready() && !session.profile()) {
    await session.load();
  }
  return true;
};
