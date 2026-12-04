import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LEGAL_CONTACT,
  LEGAL_CONTROLLER,
  LEGAL_UPDATED_AT,
  TERMS_VERSION,
} from '../core/legal';

@Component({
  selector: 'app-legal',
  imports: [RouterLink],
  template: `
    <article class="legal">
      <h1>Termos de uso</h1>
      <p class="small muted">Versão {{ termsVersion }} · vigente desde {{ updatedAt }}.</p>

      <h2>1. O serviço</h2>
      <p>
        O Smart Groceries é uma lista de compras e despensa familiar compartilhada. O serviço é
        fornecido no estado em que se encontra, sem garantia de disponibilidade contínua. O plano
        gratuito pode ter limitações de desempenho, de tempo real e de conexão. Nada nestes termos
        limita direitos do consumidor previstos no Código de Defesa do Consumidor.
      </p>

      <h2>2. Sessão, dispositivo e aceite</h2>
      <p>
        A entrada é feita por uma sessão anônima criada no navegador. Não há cadastro, senha nem
        e-mail. Quem usa o dispositivo tem acesso à sessão. Limpar os dados do navegador apaga a
        sessão e o acesso à lista. Baixe seus dados na página de privacidade antes de limpar.
      </p>
      <p>
        Para usar o app você precisa ler e aceitar a versão vigente destes termos e da Política de
        Privacidade. O aceite fica registrado com data e versão. Mudanças materiais exigem novo
        aceite no próximo acesso.
      </p>

      <h2>3. Família e convites</h2>
      <p>
        Uma sessão participa de uma família por vez. Quem entra por um convite passa a ver a lista,
        os favoritos e o histórico daquela família. O convite vale por 24 horas e até 5 usos.
        Compartilhe o link apenas com quem você confia.
      </p>
      <p>
        Para sair de uma família com outros membros, o proprietário precisa transferir a
        propriedade antes. Se o proprietário for o único membro, sair ou entrar em outra família
        apaga a família antiga e todos os dados dela.
      </p>

      <h2>4. Conteúdo</h2>
      <p>
        Você mantém a titularidade dos dados que insere. Concede apenas a licença necessária para
        operar o serviço para você e sua família. Não insira dados de terceiros sem autorização.
      </p>

      <h2>5. Uso aceitável</h2>
      <p>
        É proibido tentar acessar dados de outras famílias, automatizar acessos de forma abusiva,
        burlar limites de uso ou usar o serviço para fins ilícitos.
      </p>

      <h2>6. Privacidade</h2>
      <p>
        O tratamento de dados pessoais segue a Lei 13.709/2018 (LGPD) e está descrito na
        <a routerLink="/privacidade">Política de Privacidade</a>. O controlador é
        {{ controller }}. Pedidos e dúvidas sobre dados pessoais devem ser enviados para
        <a href="mailto:{{ contact }}">{{ contact }}</a>.
      </p>

      <h2>7. Encerramento</h2>
      <p>
        Você pode excluir a conta a qualquer momento na página de privacidade. Podemos encerrar
        contas que violem estes termos, com aviso quando possível.
      </p>

      <h2>8. Alterações</h2>
      <p>
        Estes termos podem mudar. A versão vigente fica publicada nesta página. Mudanças materiais
        serão avisadas no app e exigirão novo aceite; o uso contínuo não substitui o aceite.
      </p>

      <h2>9. Idade mínima</h2>
      <p>
        O serviço é destinado a maiores de 18 anos. Menores devem usar o app apenas com assistência
        de responsável legal, que assume estes termos.
      </p>

      <h2>10. Contato</h2>
      <p>
        Dúvidas sobre estes termos ou sobre dados pessoais:
        <a href="mailto:{{ contact }}">{{ contact }}</a>.
      </p>
    </article>
  `,
})
export class LegalPage {
  protected readonly termsVersion = TERMS_VERSION;
  protected readonly updatedAt = LEGAL_UPDATED_AT;
  protected readonly controller = LEGAL_CONTROLLER;
  protected readonly contact = LEGAL_CONTACT;
}
