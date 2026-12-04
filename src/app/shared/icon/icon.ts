import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Nome de um ícone do Google Material Symbols (estilo "Outlined"), a família
 * de ícones do Angular Material. Lista completa: https://fonts.google.com/icons
 *
 * Use o nome em snake_case, como aparece no site (ex.: "home", "settings",
 * "local_shipping"). A fonte fica em `src/styles/fonts/material-symbols` (servida pelo
 * próprio Workspace, sem depender do Google Fonts), então qualquer ícone da
 * lista funciona sem copiar arquivo.
 */
export type IconName = string;

/**
 * Ícone do Material Symbols (ligadura da fonte variável).
 *
 * - herda a cor do texto (`currentColor`) e acompanha estados como ativo e hover;
 * - `size` em px (padrão 20);
 * - `preenchido` usa a versão cheia do ícone (ex.: estrela de favorito marcada).
 */
@Component({
  selector: 'app-icon',
  template: '{{ name() }}',
  styleUrl: './icon.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'material-symbols-outlined',
    'aria-hidden': 'true',
    translate: 'no',
    '[style.--icon-size.px]': 'size()',
    '[style.--icon-fill]': 'preenchido() ? 1 : 0'
  }
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(20);
  readonly preenchido = input(false);
}
