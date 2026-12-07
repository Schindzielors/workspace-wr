import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/** Atraso para mostrar (evita piscar ao passar o mouse por cima). */
const ATRASO_MS = 400;

/**
 * Tooltip do DS (Figma "Toltip"): caixa bg/strongest, texto 10px em
 * text/inverse, até 194px, seta embaixo. Aparece acima do elemento (ou
 * abaixo, se não couber) ao passar o mouse ou focar pelo teclado.
 *
 * Uso: `<button appTooltip="Fechar">`. O estilo fica em `styles/_tooltip.scss`
 * (a caixa é inserida no `body`, fora do componente).
 */
@Directive({
  selector: '[appTooltip]',
  host: {
    '(mouseenter)': 'agendar()',
    '(focusin)': 'aoFocar($event)',
    '(mouseleave)': 'esconder()',
    '(focusout)': 'esconder()',
    '(click)': 'esconder()',
    '(keydown.escape)': 'esconder()'
  }
})
export class Tooltip {
  readonly appTooltip = input<string | null | undefined>('');

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private caixa: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.esconder());
  }

  agendar(): void {
    clearTimeout(this.timer);

    if (this.appTooltip()) {
      this.timer = setTimeout(() => this.mostrar(), ATRASO_MS);
    }
  }

  /** Pelo teclado só: foco vindo de clique não abre o tooltip. */
  aoFocar(event: FocusEvent): void {
    const alvo = event.target as HTMLElement | null;

    if (alvo?.matches(':focus-visible')) {
      this.agendar();
    }
  }

  esconder(): void {
    clearTimeout(this.timer);
    this.caixa?.remove();
    this.caixa = null;
    window.removeEventListener('scroll', this.aoRolar, true);
  }

  private readonly aoRolar = (): void => this.esconder();

  private mostrar(): void {
    const texto = this.appTooltip();
    const alvo = this.host.nativeElement;

    if (!texto || !alvo.isConnected) {
      return;
    }

    this.caixa?.remove();
    const caixa = document.createElement('div');
    caixa.className = 'dp-tooltip';
    caixa.setAttribute('role', 'tooltip');
    caixa.textContent = texto;
    document.body.appendChild(caixa);

    // Acima e centralizado; embaixo quando não cabe; sempre dentro da tela.
    const r = alvo.getBoundingClientRect();
    const c = caixa.getBoundingClientRect();
    const margem = 8;
    const embaixo = r.top - c.height - margem < 4;
    const left = Math.min(Math.max(r.left + r.width / 2 - c.width / 2, 4), window.innerWidth - c.width - 4);

    caixa.classList.toggle('dp-tooltip--embaixo', embaixo);
    caixa.style.left = `${left}px`;
    caixa.style.top = `${embaixo ? r.bottom + margem : r.top - c.height - margem}px`;
    caixa.style.setProperty('--seta-x', `${r.left + r.width / 2 - left}px`);

    this.caixa = caixa;
    window.addEventListener('scroll', this.aoRolar, true);
  }
}
