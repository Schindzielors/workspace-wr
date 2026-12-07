import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';

import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { avaliarSenha } from '../../core/auth/senha-criterios';
import { VisaoForm } from '../../layout/visao-form/visao-form';
import { Icon } from '../../shared/icon/icon';
import { WorkspaceVisaoService } from '../workspace/service/workspace-visao.service';
import { LoginBanner } from './login-banner/login-banner';
import { AppAutenticador, VejaComoFazer } from './veja-como-fazer/veja-como-fazer';
import { AuthLoginResultado } from '../../core/auth/auth.service';
import { DoisFatoresConfigurarDto } from '../../core/auth/auth.dto';
import { RedefinirSenha } from './redefinir-senha/redefinir-senha';

type Etapa = 'entrar' | 'nova-senha' | 'mfa-app' | 'mfa-qr' | 'mfa-codigo' | 'visao';

/** Situação de cada etapa no "Steps" do DS. */
type PassoStatus = 'feito' | 'atual' | 'proximo';

interface Passo {
  rotulo: string;
  status: PassoStatus;
}

/** Tamanho do código do aplicativo autenticador (TOTP). */
const DIGITOS_CODIGO = 6;

/**
 * Tela de login (Figma "1. Login", "4.0 Redefinir Senha", "3. Escolher visão").
 *
 * Etapas, sempre à esquerda do painel azul:
 * 1. Entrar: login + senha ("Esqueci minha senha" abre o modal);
 * 2. Defina sua nova senha: só quando a senha é temporária;
 * 3. Verificação em duas etapas (quando a API exigir): no primeiro acesso,
 *    escolher o app, escanear o QR code e confirmar o código; nos outros,
 *    só o código de 6 dígitos;
 * 4. Selecione por onde você quer começar: grupo / empresa / filial. Se o
 *    usuário só tiver uma opção, a etapa é pulada.
 */
@Component({
  selector: 'app-login',
  imports: [NgTemplateOutlet, Icon, LoginBanner, RedefinirSenha, VisaoForm, VejaComoFazer],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly visaoService = inject(WorkspaceVisaoService);

  readonly versao = environment.version;
  readonly ano = new Date().getFullYear();

  readonly etapa = signal<Etapa>('entrar');
  readonly enviando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly redefinirAberto = signal(false);

  // Entrar
  readonly login = signal('');
  readonly senha = signal('');
  readonly mostrarSenha = signal(false);

  // Nova senha
  private tokenTemporario = '';

  /** Senha temporária digitada no login (a API confere antes de trocar). */
  private senhaTemporaria = '';
  readonly novaSenha = signal('');
  readonly confirmacao = signal('');
  readonly mostrarNovaSenha = signal(false);
  readonly mostrarConfirmacao = signal(false);
  readonly criterios = computed(() => avaliarSenha(this.novaSenha(), this.confirmacao()));
  readonly senhaValida = computed(() => this.criterios().every(criterio => criterio.ok));

  /** Critérios ficam neutros até o usuário começar a digitar. */
  readonly avaliandoSenha = computed(() => !!this.novaSenha() || !!this.confirmacao());

  // Visão
  readonly idGrupo = signal<string | null>(null);
  readonly idEmpresa = signal<string | null>(null);
  readonly idFilial = signal<string | null>(null);
  /** Etapas percorridas até a visão. */
  private readonly passouNovaSenha = signal(false);

  // Verificação em duas etapas
  private tokenDoisFatores = '';
  /** `true` = primeiro acesso (configurar o app com o QR code). */
  readonly mfaPrimeiroAcesso = signal(false);
  readonly passouMfa = signal(false);
  readonly qr = signal<DoisFatoresConfigurarDto | null>(null);
  readonly carregandoQr = signal(false);
  readonly chaveCopiada = signal(false);
  readonly digitos = signal<string[]>(Array(DIGITOS_CODIGO).fill(''));
  readonly codigoInvalido = signal(false);
  readonly codigoCompleto = computed(() => this.digitos().every(digito => /^\d$/.test(digito)));
  readonly comoFazerAberto = signal(false);
  readonly comoFazerApp = signal<AppAutenticador | null>(null);

  /**
   * Figma "Steps": primeiro acesso com verificação = aplicativo, código e
   * visão (3 etapas). Sem verificação: entrar, [nova senha], visão.
   */
  readonly passos = computed<Passo[]>(() => {
    const etapa = this.etapa();

    if (this.mfaPrimeiroAcesso()) {
      const atual = etapa === 'mfa-app' ? 0 : etapa === 'visao' ? 2 : 1;
      return ['Aplicativo', 'Código', 'Escolher visão'].map((rotulo, i) => ({
        rotulo,
        status: i < atual ? 'feito' : i === atual ? 'atual' : 'proximo'
      }));
    }

    const rotulos = [
      'Entrar',
      ...(this.passouNovaSenha() ? ['Nova senha'] : []),
      ...(this.passouMfa() ? ['Código'] : []),
      'Escolher visão'
    ];

    return rotulos.map((rotulo, i) => ({ rotulo, status: i === rotulos.length - 1 ? 'atual' : 'feito' }));
  });

  readonly visaoCarregada = computed(
    () => this.visaoService.estrutura().length > 0 && this.visaoService.atual() !== null
  );

  constructor() {
    // Ao chegar na etapa de visão: preenche com a última visão usada e pula
    // a etapa quando só existe um caminho possível.
    effect(() => {
      if (this.etapa() !== 'visao' || !this.visaoCarregada()) {
        return;
      }

      untracked(() => {
        const atual = this.visaoService.atual()!;
        this.idGrupo.set(atual.idGrupo);
        this.idEmpresa.set(atual.idEmpresa);
        this.idFilial.set(atual.idFilial);

        if (this.unicaOpcao()) {
          this.confirmarVisao();
        }
      });
    });
  }

  // ---------------------------------------------------------------------
  // Etapa 1: Entrar
  // ---------------------------------------------------------------------

  entrar(event: Event): void {
    event.preventDefault();

    if (this.enviando()) {
      return;
    }

    if (!this.login().trim() || !this.senha()) {
      this.erro.set('Informe seu login e sua senha.');
      return;
    }

    this.iniciarEnvio();

    this.auth.entrar(this.login(), this.senha()).subscribe({
      next: resultado => {
        this.enviando.set(false);

        if (resultado.tipo === 'senha-temporaria') {
          this.tokenTemporario = resultado.tokenTemporario;
          this.senhaTemporaria = this.senha();
          this.etapa.set('nova-senha');
          this.passouNovaSenha.set(true);
          this.focar('nova-senha');
        } else {
          this.seguir(resultado);
        }

        this.senha.set('');
      },
      error: (erro: Error) => this.falhar(erro)
    });
  }

  // ---------------------------------------------------------------------
  // Etapa 2: Nova senha
  // ---------------------------------------------------------------------

  salvarNovaSenha(event: Event): void {
    event.preventDefault();

    if (this.enviando() || !this.senhaValida()) {
      return;
    }

    if (this.novaSenha() === this.senhaTemporaria) {
      this.erro.set('A nova senha precisa ser diferente da senha temporária.');
      return;
    }

    this.iniciarEnvio();

    this.auth.definirNovaSenha(this.tokenTemporario, this.senhaTemporaria, this.novaSenha()).subscribe({
      next: resultado => {
        this.enviando.set(false);
        this.senhaTemporaria = '';
        this.tokenTemporario = '';
        this.novaSenha.set('');
        this.confirmacao.set('');
        this.seguir(resultado);
      },
      error: (erro: Error) => this.falhar(erro)
    });
  }

  // ---------------------------------------------------------------------
  // Verificação em duas etapas
  // ---------------------------------------------------------------------

  /** Depois do login (ou da nova senha): código do autenticador ou visão. */
  private seguir(resultado: AuthLoginResultado): void {
    if (resultado.tipo !== 'dois-fatores') {
      this.irParaVisao();
      return;
    }

    this.tokenDoisFatores = resultado.tokenTemporario;
    this.mfaPrimeiroAcesso.set(!resultado.configurado);
    this.irParaEtapa(resultado.configurado ? 'mfa-codigo' : 'mfa-app');
  }

  /** "Continuar" na escolha do aplicativo: gera o QR code. */
  irParaQr(): void {
    this.irParaEtapa('mfa-qr');

    if (this.qr() || this.carregandoQr()) {
      return;
    }

    this.carregandoQr.set(true);
    this.auth.configurarDoisFatores(this.tokenDoisFatores).subscribe({
      next: qr => {
        this.carregandoQr.set(false);
        this.qr.set(qr);
      },
      error: (erro: Error) => {
        this.carregandoQr.set(false);
        this.erro.set(erro.message);
      }
    });
  }

  irParaCodigo(): void {
    this.irParaEtapa('mfa-codigo');
  }

  /** "Voltar" das etapas de verificação. */
  voltar(): void {
    const etapa = this.etapa();

    if (etapa === 'mfa-qr') {
      this.irParaEtapa('mfa-app');
    } else if (etapa === 'mfa-codigo' && this.mfaPrimeiroAcesso()) {
      this.irParaEtapa('mfa-qr');
    } else {
      // Recomeça o login (o token provisório é descartado).
      this.tokenDoisFatores = '';
      this.qr.set(null);
      this.mfaPrimeiroAcesso.set(false);
      this.irParaEtapa('entrar');
      this.focar('login');
    }
  }

  abrirComoFazer(app: AppAutenticador | null): void {
    this.comoFazerApp.set(app);
    this.comoFazerAberto.set(true);
  }

  copiarChave(): void {
    const chave = this.qr()?.chave;

    if (!chave) {
      return;
    }

    navigator.clipboard?.writeText(chave.replace(/\s/g, '')).then(() => {
      this.chaveCopiada.set(true);
      setTimeout(() => this.chaveCopiada.set(false), 2000);
    });
  }

  /** Chave em grupos de 4 (como no Figma: "54DE 7A24 D839 ..."). */
  chaveFormatada(chave: string): string {
    return chave.replace(/\s/g, '').replace(/(.{4})/g, '$1 ').trim();
  }

  // Campos do código: um dígito por caixa, colar distribui o código inteiro.

  digitar(event: Event, indice: number): void {
    const campo = event.target as HTMLInputElement;
    const numeros = campo.value.replace(/\D/g, '');

    this.codigoInvalido.set(false);

    if (numeros.length > 1) {
      this.preencherCodigo(numeros, indice);
      return;
    }

    this.atualizarDigito(indice, numeros);
    campo.value = numeros;

    if (numeros && indice < DIGITOS_CODIGO - 1) {
      this.focarDigito(indice + 1);
    }
  }

  teclaNoDigito(event: KeyboardEvent, indice: number): void {
    const campo = event.target as HTMLInputElement;

    if (event.key === 'Backspace' && !campo.value && indice > 0) {
      event.preventDefault();
      this.atualizarDigito(indice - 1, '');
      this.focarDigito(indice - 1);
    } else if (event.key === 'ArrowLeft' && indice > 0) {
      event.preventDefault();
      this.focarDigito(indice - 1);
    } else if (event.key === 'ArrowRight' && indice < DIGITOS_CODIGO - 1) {
      event.preventDefault();
      this.focarDigito(indice + 1);
    }
  }

  colarCodigo(event: ClipboardEvent, indice: number): void {
    const texto = event.clipboardData?.getData('text') ?? '';
    const numeros = texto.replace(/\D/g, '');

    if (numeros) {
      event.preventDefault();
      this.codigoInvalido.set(false);
      this.preencherCodigo(numeros, indice);
    }
  }

  validarCodigo(event?: Event): void {
    event?.preventDefault();

    if (this.enviando() || !this.codigoCompleto()) {
      return;
    }

    this.iniciarEnvio();
    this.auth.validarCodigo(this.tokenDoisFatores, this.digitos().join('')).subscribe({
      next: () => {
        this.enviando.set(false);
        this.tokenDoisFatores = '';
        this.passouMfa.set(true);
        this.irParaVisao();
      },
      error: (erro: Error) => {
        this.enviando.set(false);

        if (erro.message === 'Código inválido') {
          this.codigoInvalido.set(true);
          this.focarDigito(0, true);
        } else {
          this.erro.set(erro.message);
        }
      }
    });
  }

  private preencherCodigo(numeros: string, inicio: number): void {
    const digitos = [...this.digitos()];

    for (let i = 0; i < numeros.length && inicio + i < DIGITOS_CODIGO; i++) {
      digitos[inicio + i] = numeros[i];
    }

    this.digitos.set(digitos);
    this.focarDigito(Math.min(inicio + numeros.length, DIGITOS_CODIGO - 1));
  }

  private atualizarDigito(indice: number, valor: string): void {
    this.digitos.update(digitos => digitos.map((digito, i) => (i === indice ? valor : digito)));
  }

  private focarDigito(indice: number, selecionar = false): void {
    requestAnimationFrame(() => {
      const campo = document.getElementById(`codigo-${indice}`) as HTMLInputElement | null;
      campo?.focus();

      if (selecionar) {
        campo?.select();
      }
    });
  }

  private irParaEtapa(etapa: Etapa): void {
    this.erro.set(null);
    this.etapa.set(etapa);

    if (etapa === 'mfa-codigo') {
      this.digitos.set(Array(DIGITOS_CODIGO).fill(''));
      this.codigoInvalido.set(false);
      this.focarDigito(0);
    }
  }

  // ---------------------------------------------------------------------
  // Etapa 4: Visão
  // ---------------------------------------------------------------------

  confirmarVisao(event?: Event): void {
    event?.preventDefault();
    const idGrupo = this.idGrupo();

    if (this.enviando()) {
      return;
    }

    // Sem visão (API falhou): entra mesmo assim, com a última visão salva.
    if (!idGrupo) {
      this.abrirWorkspace();
      return;
    }

    this.iniciarEnvio();

    this.visaoService
      .selecionar({ idGrupo, idEmpresa: this.idEmpresa(), idFilial: this.idFilial() })
      .subscribe({
        next: () => this.abrirWorkspace(),
        error: () => this.falhar(new Error('Não foi possível salvar a visão. Tente novamente.'))
      });
  }

  // ---------------------------------------------------------------------

  private irParaVisao(): void {
    this.visaoService.carregar();
    this.etapa.set('visao');
  }

  /** Um grupo, com uma empresa, com uma filial (ou nenhuma). */
  private unicaOpcao(): boolean {
    const grupos = this.visaoService.filhos(null, 'grupo');
    const empresas = grupos.length === 1 ? this.visaoService.filhos(grupos[0].id, 'empresa') : [];
    const filiais = empresas.length === 1 ? this.visaoService.filhos(empresas[0].id, 'filial') : [];

    return grupos.length === 1 && empresas.length <= 1 && filiais.length <= 1;
  }

  private abrirWorkspace(): void {
    this.router.navigateByUrl('/');
  }

  private iniciarEnvio(): void {
    this.enviando.set(true);
    this.erro.set(null);
  }

  private falhar(erro: Error): void {
    this.enviando.set(false);
    this.erro.set(erro.message);
  }

  private focar(id: string): void {
    requestAnimationFrame(() => document.getElementById(id)?.focus());
  }
}
