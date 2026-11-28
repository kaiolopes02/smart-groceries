// Gera src/environments/environment.prod.ts a partir de variáveis de ambiente do build.
// A configuração web do Firebase é pública; segredos nunca entram aqui.
import { writeFileSync } from 'node:fs';

const required = [
  'API_BASE',
  'FIREBASE_API_KEY',
  'FIREBASE_AUTH_DOMAIN',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_APP_ID',
];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  console.warn(`Aviso: variáveis de ambiente ausentes: ${missing.join(', ')}`);
}

const value = (key) => process.env[key] ?? `__${key}__`;

const content = `// Gerado por scripts/env.mjs. Não edite à mão.
export const environment = {
  production: true,
  apiBase: '${value('API_BASE')}',
  useEmulators: false,
  firebase: {
    apiKey: '${value('FIREBASE_API_KEY')}',
    authDomain: '${value('FIREBASE_AUTH_DOMAIN')}',
    projectId: '${value('FIREBASE_PROJECT_ID')}',
    appId: '${value('FIREBASE_APP_ID')}',
  },
};
`;

writeFileSync(new URL('../src/environments/environment.prod.ts', import.meta.url), content);
console.log('environment.prod.ts gerado.');
