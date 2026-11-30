import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiError, ApiService } from '../core/api.service';
import { ConfirmService } from '../core/confirm.service';
import { dateLabel } from '../core/format';
import { Household, Member } from '../core/models';
import { NoticeService } from '../core/notice.service';
import { SessionService } from '../core/session.service';

@Component({
  selector: 'app-family',
  imports: [FormsModule],
  template: `
    <h1>Família</h1>

    @if (household(); as hh) {
      <section class="section stack">
        <div class="row">
          <div class="grow">
            <h2 class="flush">{{ hh.name }}</h2>
            <p class="small muted flush">
              Você é {{ hh.role === 'OWNER' ? 'proprietário' : 'membro' }}.
            </p>
          </div>
        </div>

        @if (hh.role === 'OWNER') {
          <form class="row" (ngSubmit)="rename()" novalidate>
            <div class="grow">
              <label for="family-name">Nome da família</label>
              <input id="family-name" name="name" maxlength="60" [(ngModel)]="name" />
            </div>
            <button type="submit" [disabled]="busy()" class="align-end">Renomear</button>
          </form>
        }
      </section>

      <section class="section">
        <h2>Membros</h2>
        <ul class="plain-list">
          @for (member of hh.members; track member.uid) {
            <li class="item">
              <div class="grow">
                <div class="name">{{ memberName(member) }}</div>
                <div class="meta">
                  {{ member.role === 'OWNER' ? 'Proprietário' : 'Membro' }} · desde
                  {{ dateLabel(member.joinedAt) }}
                </div>
              </div>
              @if (hh.role === 'OWNER' && member.uid !== hh.ownerUid) {
                <div class="row">
                  <button type="button" (click)="transfer(member)" [disabled]="busy()">
                    Tornar proprietário
                  </button>
                  <button
                    class="danger"
                    type="button"
                    (click)="removeMember(member)"
                    [disabled]="busy()"
                  >
                    Remover
                  </button>
                </div>
              }
            </li>
          }
        </ul>
      </section>

      @if (hh.role === 'OWNER') {
        <section class="section stack">
          <h2>Convidar</h2>
          <p class="small muted">
            O convite vale 24 horas e para até 5 pessoas. Compartilhe apenas com quem você confia.
          </p>
          <div class="row">
            <button class="primary" type="button" (click)="createInvite()" [disabled]="busy()">
              Gerar convite
            </button>
          </div>
          @if (inviteLink()) {
            <div class="field">
              <label for="invite-link">Link do convite</label>
              <input id="invite-link" readonly [value]="inviteLink()" (focus)="select($event)" />
            </div>
            <button type="button" (click)="copyInvite()">Copiar link</button>
          }
        </section>
      }

      <section class="section stack">
        <h2>Sair da família</h2>
        @if (hh.role === 'OWNER' && hh.members.length > 1) {
          <p class="small">Transfira a propriedade para outro membro antes de sair.</p>
        } @else {
          <p class="small">
            @if (hh.members.length === 1) {
              Você é o único membro. Sair apaga a família e todos os dados dela.
            } @else {
              Você deixa de ver a lista desta família.
            }
          </p>
          <button class="danger" type="button" (click)="leave()" [disabled]="busy()">
            Sair da família
          </button>
        }
      </section>
    } @else {
      <p class="muted">Carregando…</p>
    }
  `,
})
export class FamilyPage {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly notices = inject(NoticeService);
  private readonly confirms = inject(ConfirmService);

  protected readonly household = signal<Household | null>(null);
  protected readonly busy = signal(false);
  protected readonly inviteLink = signal('');
  protected readonly dateLabel = dateLabel;
  protected name = '';

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    try {
      const household = await this.api.get<Household>('/api/households/current');
      this.household.set(household);
      this.name = household.name;
    } catch (error) {
      this.notices.error(
        error instanceof ApiError ? error.message : 'Falha ao carregar a família.',
      );
    }
  }

  protected memberName(member: Member): string {
    const name = member.displayName?.trim();
    if (member.uid === this.session.profile()?.uid) {
      return name ? `${name} (você)` : 'Você';
    }
    return name || `Membro ${member.uid.slice(0, 6)}`;
  }

  protected select(event: Event): void {
    (event.target as HTMLInputElement).select();
  }

  protected async rename(): Promise<void> {
    await this.run(async () => {
      await this.api.patch('/api/households/current', { name: this.name.trim() });
      await this.session.load();
      this.notices.info('Nome atualizado.');
    });
  }

  protected async createInvite(): Promise<void> {
    await this.run(async () => {
      const result = await this.api.post<{ token: string; expiresAt: string }>(
        '/api/households/current/invites',
      );
      this.inviteLink.set(`${location.origin}/convite/${encodeURIComponent(result.token)}`);
      this.notices.info('Convite gerado. Compartilhe o link.');
    });
  }

  protected async copyInvite(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.inviteLink());
      this.notices.info('Link copiado.');
    } catch {
      this.notices.error('Não foi possível copiar. Selecione o link manualmente.');
    }
  }

  protected async transfer(member: Member): Promise<void> {
    const confirmed = await this.confirms.ask({
      title: 'Transferir a propriedade?',
      body: `${this.memberName(member)} passa a ser o proprietário e você deixa de ser.`,
      confirmLabel: 'Transferir',
    });
    if (!confirmed) {
      return;
    }
    await this.run(async () => {
      await this.api.post('/api/households/current/transfer', { uid: member.uid });
      this.notices.info('Propriedade transferida.');
    });
  }

  protected async removeMember(member: Member): Promise<void> {
    const confirmed = await this.confirms.ask({
      title: 'Remover membro?',
      body: `${this.memberName(member)} perde o acesso à lista desta família.`,
      confirmLabel: 'Remover',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    await this.run(async () => {
      await this.api.delete(`/api/households/current/members/${member.uid}`);
      this.notices.info('Membro removido.');
    });
  }

  protected async leave(): Promise<void> {
    const household = this.household();
    const solo = household !== null && household.members.length === 1;
    const confirmed = await this.confirms.ask({
      title: 'Sair da família?',
      body: solo
        ? 'Você é o único membro. Sair apaga a família e todos os dados dela.'
        : 'Você perderá o acesso à lista desta família.',
      confirmLabel: 'Sair da família',
      danger: true,
    });
    if (!confirmed) {
      return;
    }
    await this.run(async () => {
      await this.api.post('/api/households/current/leave');
      await this.session.load();
      await this.router.navigate(['/familia']);
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set(true);
    try {
      await action();
      await this.load();
    } catch (error) {
      this.notices.error(error instanceof ApiError ? error.message : 'Não foi possível concluir.');
    } finally {
      this.busy.set(false);
    }
  }
}
