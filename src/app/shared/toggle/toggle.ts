import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Interruptor liga/desliga (Figma "Notificações"). `role="switch"`. */
@Component({
  selector: 'app-toggle',
  template: `
    <button type="button" class="toggle" role="switch"
      [attr.aria-checked]="checked()" [attr.aria-label]="label()"
      [disabled]="disabled()" (click)="checkedChange.emit(!checked())">
      <span class="toggle__thumb"></span>
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
    }

    /* DS "Toggle": trilho 40 x 24, radius full; ligado = bg/primary/strong. */
    .toggle {
      position: relative;
      width: 40px;
      height: 24px;
      padding: 0;
      border: 0;
      border-radius: var(--dp-radius-full);
      background: var(--dp-color-neutral-500);
      cursor: pointer;
      transition: background 150ms ease;
    }

    .toggle[aria-checked='true'] {
      background: var(--dp-color-bg-primary-strong);
    }

    .toggle__thumb {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 20px;
      height: 20px;
      border-radius: 50%;
      background: var(--dp-color-white);
      box-shadow: 0 1px 2px rgba(3, 7, 18, 0.2);
      transition: transform 150ms ease;
    }

    .toggle[aria-checked='true'] .toggle__thumb {
      transform: translateX(16px);
    }

    .toggle:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .toggle:focus-visible {
      outline: 2px solid var(--dp-color-border-focus);
      outline-offset: 2px;
    }

    @media (prefers-reduced-motion: reduce) {
      .toggle,
      .toggle__thumb {
        transition: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Toggle {
  readonly checked = input(false);
  readonly label = input.required<string>();
  readonly disabled = input(false);
  readonly checkedChange = output<boolean>();
}
