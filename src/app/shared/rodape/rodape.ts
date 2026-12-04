import { ChangeDetectionStrategy, Component } from '@angular/core';

import { environment } from '../../../environments/environment';

/** Rodapé do Workspace: logo Datapar + versão (Figma "Footer Container"). */
@Component({
  selector: 'app-rodape',
  templateUrl: './rodape.html',
  styleUrl: './rodape.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Rodape {
  readonly versao = environment.version;
}
