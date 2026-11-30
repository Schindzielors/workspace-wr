import { WorkspaceApplication } from '../../features/workspace/model/workspace-application.model';
import { IconName } from './icon';

/**
 * Nomes antigos do campo `icon` (WR_WORKSPACE_MENU.ICONE, da época dos
 * ícones Phosphor) convertidos para o Material Symbols. Qualquer outro valor
 * é usado como nome do Material Symbols (ex.: "local_shipping").
 */
const ALIASES: Record<string, IconName> = {
  'map-trifold': 'map',
  truck: 'local_shipping'
};

/** Nome válido do Material Symbols: minúsculas, números e "_". */
const NOME_MATERIAL = /^[a-z0-9_]+$/;

/**
 * Ícone da aplicação, usado no header e no título do menu lateral.
 *
 * Usa o `icon` da API (WR_WORKSPACE_MENU.ICONE). Sem ícone, segue o Figma:
 * WR usa mapa e Rodopar usa caminhão.
 */
export function applicationIcon(application: WorkspaceApplication): IconName {
  const informado = application.icon?.trim().toLowerCase();

  if (informado) {
    const nome = ALIASES[informado] ?? informado;

    if (NOME_MATERIAL.test(nome)) {
      return nome;
    }
  }

  const name = `${application.system} ${application.title}`.toLowerCase();

  if (name.includes('rodopar')) {
    return 'local_shipping';
  }

  if (/\bwr\b/.test(name) || name.includes('-wr')) {
    return 'map';
  }

  return 'grid_view';
}
