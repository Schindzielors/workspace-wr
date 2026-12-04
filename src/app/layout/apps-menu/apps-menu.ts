import { afterNextRender, ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';

import { Icon } from '../../shared/icon/icon';

export type AppsMenuDestino = 'conectores' | 'paineis';

/**
 * Menu do botão de aplicações do header (Figma "Conectores"): atalhos para
 * Conectores e Painéis. Abre logo abaixo do botão, alinhado à direita.
 * Esc ou clique fora fecha.
 */
@Component({
  selector: 'app-apps-menu',
  imports: [Icon],
  templateUrl: './apps-menu.html',
  styleUrl: './apps-menu.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown.escape)': 'fechar.emit()'
  }
})
export class AppsMenu {
  /** Posição do painel (calculada pelo shell a partir do botão). */
  readonly top = input(88);
  readonly right = input(12);

  readonly escolhido = output<AppsMenuDestino>();
  readonly fechar = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.apps-menu__card')?.focus());
  }
}
