import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, Input, output, signal } from '@angular/core';

import { WorkspaceApplication } from '../../features/workspace/model/workspace-application.model';
import { WorkspaceMenuItem } from '../../features/workspace/model/workspace-menu-item.model';
import { WorkspaceTabsService } from '../../features/workspace/service/workspace-tabs.service';
import { WorkspaceFavoritosService } from '../../features/workspace/service/workspace-favoritos.service';
import { WorkspaceFavorito } from '../../features/workspace/model/workspace-favorito.model';
import { urlDaTela } from '../../features/workspace/utils/workspace-url';
import { Icon, IconName } from '../../shared/icon/icon';
import { applicationIcon } from '../../shared/icon/application-icon';
import { Tooltip } from '../../shared/tooltip/tooltip';

@Component({
  selector: 'app-application-menu',
  imports: [NgTemplateOutlet, Icon, Tooltip],
  templateUrl: './application-menu.html',
  styleUrl: './application-menu.scss'
})
export class ApplicationMenu {
  private readonly expandedItems = new Set<string>();
  private readonly tabsService = inject(WorkspaceTabsService);
  private readonly favoritosService = inject(WorkspaceFavoritosService);

  readonly searchTerm = signal('');
  readonly systemSectionOpen = signal(true);
  readonly favoritesSectionOpen = signal(true);

  constructor() {
    this.favoritosService.carregar();
  }

  toggleFavoritesSection(): void {
    this.favoritesSectionOpen.update(open => !open);
  }

  /** Favoritos desta aplicação (seção "Favoritos"), filtrados pela busca. */
  favoritosVisiveis(): WorkspaceFavorito[] {
    if (!this.application) {
      return [];
    }

    const query = this.searchTerm();

    return this.favoritosService
      .favoritosDaAplicacao(this.application.system)
      .filter(favorito => !query || favorito.titulo.toLocaleLowerCase().includes(query));
  }

  isFavorito(item: WorkspaceMenuItem): boolean {
    return this.favoritosService.isFavorito(item.id);
  }

  toggleFavorito(event: MouseEvent, item: WorkspaceMenuItem): void {
    event.stopPropagation();

    if (this.application) {
      this.favoritosService.alternar(item, this.application);
    }
  }

  isFavoritoAtivo(favorito: WorkspaceFavorito): boolean {
    return this.tabsService.activeTab()?.id === favorito.idMenu;
  }

  abrirFavorito(favorito: WorkspaceFavorito): void {
    const url = this.application && urlDaTela(this.application, favorito.rota, favorito.origem);

    if (!this.application || !url) {
      return;
    }

    this.tabsService.openTab({
      id: favorito.idMenu,
      title: favorito.titulo,
      system: this.application.system,
      url
    });
  }
  readonly collapseRequested = output<void>();

  @Input() application?: WorkspaceApplication;

  get applicationIconName(): IconName {
    return this.application ? applicationIcon(this.application) : 'grid_view';
  }

  toggleSystemSection(): void {
    this.systemSectionOpen.update(open => !open);
  }

  /** Pasta aberta pelo usuário, ou aberta automaticamente durante a busca. */
  isOpen(item: WorkspaceMenuItem): boolean {
    return this.isExpanded(item) || !!this.searchTerm();
  }

  updateSearch(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value.trim().toLocaleLowerCase());
  }

  matchesSearch(item: WorkspaceMenuItem): boolean {
    const query = this.searchTerm();
    if (!query) {
      return true;
    }

    return item.title.toLocaleLowerCase().includes(query)
      || !!item.children?.some(child => this.matchesSearch(child));
  }

  isActive(item: WorkspaceMenuItem): boolean {
    const activeTab = this.tabsService.activeTab();
    if (!activeTab || !this.application) {
      return false;
    }

    return activeTab.id === item.id
      && activeTab.system === this.application.system;
  }

  openMenuItem(item: WorkspaceMenuItem): void {
    if (!item.system || !item.url) {
      return;
    }

    this.tabsService.openTab({
      id: item.id,
      title: item.title,
      system: item.system,
      url: item.url
    });
  }

  isExpanded(item: WorkspaceMenuItem): boolean {
    return this.expandedItems.has(item.id);
  }

  toggleItem(item: WorkspaceMenuItem): void {
    if (!item.children?.length) {
      this.openMenuItem(item);
      return;
    }

    if (this.expandedItems.has(item.id)) {
      this.expandedItems.delete(item.id);
      return;
    }

    this.expandedItems.add(item.id);
  }
}
