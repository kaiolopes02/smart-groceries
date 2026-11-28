// Gera src/environments/environment.prod.ts a partir do ambiente (.env ou variáveis do shell).
// A configuração web do Firebase é pública; segredos nunca entram aqui.
import { writeFileSync } from 'node:fs';

try {
  process.loadEnvFile('../.env');
} catch {
  try {
    process.loadEnvFile('.env');
  } catch {
    // Sem .env: usa apenas as variáveis do processo.
  }
}

const required = [
  'FIREBASE_API_KEY',
  'FIREBASE_AUTH_DOMAIN',
  'FIREBASE_PROJECT_ID',
  'FIREBASE_APP_ID',
];
const missing = required.filter((key) => !process.env[key]);
if (missing.length) {
  // Falhar cedo: um dist com __FIREBASE_API_KEY__ quebra o app inteiro em silêncio.
  console.error(`Erro: variáveis de ambiente ausentes: ${missing.join(', ')}`);
  console.error('Defina as variáveis do build de produção (veja .env.example).');
  process.exit(1);
}

const value = (key) => process.env[key] ?? `__${key}__`;
// API_BASE vazio = mesma origem do documento (backend servindo o Angular).
const apiBase = process.env.API_BASE ?? '';

const content = `// Gerado por scripts/env.mjs. Não edite à mão.
export const environment = {
  production: true,
  apiBase: '${apiBase}',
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
