import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';

import { Icon, IconName } from '../../../shared/icon/icon';

export type AppAutenticador = 'datapar' | 'google';

interface Guia {
  nome: string;
  icone: IconName;
  passos: string[];
  rodape?: string;
}

/**
 * Textos do Figma ("Modal - Veja como fazer"). O Figma usa o Microsoft
 * Authenticator; o Workspace usa o Google Authenticator (mesmo padrão do App Datapar).
 */
const GUIAS: Record<AppAutenticador, Guia> = {
  datapar: {
    nome: 'App Datapar',
    icone: 'smartphone',
    passos: [
      'Abra o App Datapar no celular.',
      'Acesse Configurações > Autenticator.',
      'Toque em Adicionar primeira conta.',
      'Feche esta janela e escaneie o QR code exibido na tela.',
      'Clique em Continuar e insira o código de 6 dígitos gerado.'
    ]
  },
  google: {
    nome: 'Google Authenticator',
    icone: 'shield_lock',
    passos: [
      'Abra o Google Authenticator.',
      'Toque em + para adicionar um código.',
      'Selecione Ler código QR.',
      'Feche esta janela e escaneie o QR code exibido na tela.',
      'Clique em Continuar e insira o código de 6 dígitos gerado.'
    ],
    rodape: 'Não consegue escanear? No aplicativo, toque em + > Inserir chave de configuração e digite a chave exibida na tela.'
  }
};

/**
 * "Veja como fazer" (Figma "Modal - Veja como fazer"): escolhe o aplicativo
 * e mostra o passo a passo de como adicionar a conta.
 */
@Component({
  selector: 'app-veja-como-fazer',
  imports: [Icon],
  templateUrl: './veja-como-fazer.html',
  styleUrl: './veja-como-fazer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown.escape)': 'fechar.emit()' }
})
export class VejaComoFazer {
  /** Abre direto no passo a passo de um app (null = lista de apps). */
  readonly inicial = input<AppAutenticador | null>(null);
  readonly fechar = output<void>();

  readonly apps: AppAutenticador[] = ['datapar', 'google'];
  readonly guias = GUIAS;
  readonly app = signal<AppAutenticador | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      this.app.set(this.inicial());
      this.focar();
    });
  }

  escolher(app: AppAutenticador | null): void {
    this.app.set(app);
    this.focar();
  }

  private focar(): void {
    requestAnimationFrame(() => this.host.nativeElement.querySelector<HTMLElement>('[data-foco]')?.focus());
  }
}
