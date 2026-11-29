/* Roda antes do bundle: aplica o tema salvo e marca o início do boot.
   Fica em arquivo separado porque a CSP de produção permite só scripts do próprio host. */
(function () {
  window.__sgBootStart = Date.now();
  try {
    var theme = localStorage.getItem('smart-groceries-theme');
    if (theme) document.documentElement.dataset.theme = theme;
  } catch (error) {
    /* localStorage bloqueado: segue no tema padrão. */
  }
})();
