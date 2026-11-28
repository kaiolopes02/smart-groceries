# ADR-011 — Tempo real melhor esforço no plano gratuito

**Contexto:** o deploy usa o plano gratuito do provedor, com pouca CPU e reinício por inatividade.
Conexões longas podem ser encerradas.

**Decisão:** tratar SSE como melhor esforço:

- Heartbeat de 20 s.
- Reconexão com backoff exponencial (2 s a 30 s).
- Sondagem de segurança a cada 15 s.
- Indicador de conexão na interface ("Ao vivo", "Reconectando…", "Offline").
- Estado do cliente: 1 instância, `-Xmx320m`.

**Consequências:**

- A lista converge mesmo sem SSE.
- Consumo de CPU e memória cabe no plano gratuito.
- Pico de tráfego pode degradar o tempo real, sem perder dados.
