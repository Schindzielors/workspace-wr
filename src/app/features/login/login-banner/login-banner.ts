import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Banner da direita nas telas de acesso (Figma "Banner" / Variant2):
 * foto, degradê azul, linhas decorativas, pessoas recortadas por cima das
 * linhas e o título "Com quem move o Brasil".
 *
 * As camadas ficam num "palco" com a proporção do Figma (792 x 876) que
 * cobre o banner (como object-fit: cover); o título fica fixo no canto.
 */
@Component({
  selector: 'app-login-banner',
  templateUrl: './login-banner.html',
  styleUrl: './login-banner.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' }
})
export class LoginBanner {
  /** Sem a imagem (ainda não publicada), o banner fica só com o azul. */
  esconder(event: Event): void {
    (event.target as HTMLElement).style.display = 'none';
  }
}
