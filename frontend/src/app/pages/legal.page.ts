import { Component } from '@angular/core';

@Component({
  selector: 'app-legal',
  template: `
    <article class="legal">
      <h1>Termos de uso</h1>
      <p class="small muted">Versão 1.0 · vigente desde a publicação inicial.</p>

      <h2>1. O serviço</h2>
      <p>
        O Smart Groceries é uma lista de compras e despensa familiar compartilhada. O serviço
        é fornecido como está, sem garantia de disponibilidade contínua. O plano gratuito
        pode ter limitações de desempenho e de conexão em tempo real.
      </p>

      <h2>2. Sua conta</h2>
      <p>
        Você é responsável por manter a senha em segredo e por todas as ações feitas na sua
        conta. Uma conta pertence a uma família por vez. Você pode sair, mas o proprietário
        precisa transferir a propriedade antes de sair se houver outros membros.
      </p>

      <h2>3. Conteúdo</h2>
      <p>
        Você mantém a titularidade dos dados que insere. Concede apenas a licença necessária
        para operar o serviço para você e sua família. Não insira dados de terceiros sem
        autorização.
      </p>

      <h2>4. Uso aceitável</h2>
      <p>
        É proibido tentar acessar dados de outras famílias, automatizar acessos de forma
        abusiva, burlar limites de uso ou usar o serviço para fins ilícitos.
      </p>

      <h2>5. Privacidade</h2>
      <p>
        O tratamento de dados pessoais segue a Lei 13.709/2018 (LGPD) e está descrito na
        <a href="/privacidade">Política de Privacidade</a>.
      </p>

      <h2>6. Encerramento</h2>
      <p>
        Você pode excluir a conta a qualquer momento na página de privacidade. Podemos
        encerrar contas que violem estes termos, com aviso quando possível.
      </p>

      <h2>7. Contato</h2>
      <p>
        Dúvidas sobre estes termos ou sobre dados pessoais devem ser enviadas ao encarregado
        de dados indicado na Política de Privacidade.
      </p>
    </article>
  `,
})
export class LegalPage {}
