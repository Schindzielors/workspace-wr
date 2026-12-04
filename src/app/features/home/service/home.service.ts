import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { appConfig } from '../../../core/config/app-config';
import { buildSystemId } from '../../workspace/utils/workspace-url';
import {
  HomeConectorDto,
  HomeListResponseDto,
  HomePainelDto
} from '../dto/home.dto';
import {
  HomeConector,
  HomeConectorStatus,
  HomePainel
} from '../model/home.model';

/**
 * Dados da Home do Workspace, lidos de `/api/WorkspaceHome`.
 *
 * Os dados simulados ficam na própria API (WorkspaceHomeController), então
 * este serviço já está ligado de verdade: quando o backend trocar o mock
 * pelas consultas reais, nada muda aqui.
 *
 * Cada método converte o DTO da API (camelCase) para o modelo usado pelos
 * componentes.
 */
@Injectable({
  providedIn: 'root'
})
export class HomeService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${appConfig.apiUrl}/api/WorkspaceHome`;

  /** Conectores disponíveis (coluna "Conectores"). GET /api/WorkspaceHome/Conectores */
  carregarConectores(): Observable<HomeConector[]> {
    return this.http
      .get<HomeListResponseDto<HomeConectorDto>>(`${this.apiUrl}/Conectores`)
      .pipe(map(response => response.items.map(dto => this.mapConector(dto))));
  }

  /** Painéis favoritos do usuário (coluna "Painéis"). GET /api/WorkspaceHome/Paineis */
  carregarPaineis(): Observable<HomePainel[]> {
    return this.http
      .get<HomeListResponseDto<HomePainelDto>>(`${this.apiUrl}/Paineis`)
      .pipe(map(response => response.items.map(dto => this.mapPainel(dto))));
  }

  // ---------------------------------------------------------------------
  // Conversão DTO (API) -> modelo (componentes)
  // ---------------------------------------------------------------------

  private mapConector(dto: HomeConectorDto): HomeConector {
    return {
      id: dto.id.toString(),
      nome: dto.nome,
      descricao: dto.descricao,
      categoria: dto.categoria,
      status: this.mapConectorStatus(dto.status),
      logoUrl: dto.logoUrl ?? undefined
    };
  }

  private mapConectorStatus(status: string): HomeConectorStatus {
    switch (status?.toUpperCase()) {
      case 'ATIVO':
        return 'ativo';
      case 'EM_ANALISE':
        return 'em-analise';
      case 'AGUARDANDO_CONFIGURACAO':
        return 'aguardando-configuracao';
      case 'DISPONIVEL':
        return 'disponivel';
      default:
        return 'inativo';
    }
  }

  private mapPainel(dto: HomePainelDto): HomePainel {
    return {
      id: dto.id.toString(),
      titulo: dto.titulo,
      sistema: dto.projeto ? buildSystemId(dto.projeto) : undefined,
      rota: dto.rota ?? undefined
    };
  }
}
