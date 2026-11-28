import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { AuthService } from './auth.service';
import { SessionService } from './session.service';

/** Espera a sessão anônima e carrega o perfil. O backend cria a família no primeiro acesso. */
export const sessionGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const session = inject(SessionService);
  // Nunca deixa a navegação pendurada: 8 s é o teto para a sessão anônima.
  await Promise.race([auth.ready, new Promise((resolve) => setTimeout(resolve, 8000))]);
  if (auth.user() && !session.profile()) {
    await session.load();
  }
  return true;
};
