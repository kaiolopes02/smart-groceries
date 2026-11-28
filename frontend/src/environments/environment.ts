export const environment = {
  production: false,
  // Celular e PC usam o mesmo host do documento para chegar à API na rede local.
  apiBase: `http://${location.hostname}:8080`,
  useEmulators: true,
  firebase: {
    // Valores de demonstração: o emulador não valida a apiKey.
    apiKey: 'demo-api-key',
    authDomain: 'demo-smart-groceries.firebaseapp.com',
    projectId: 'demo-smart-groceries',
    appId: '1:000000000000:web:0000000000000000000000',
  },
};
