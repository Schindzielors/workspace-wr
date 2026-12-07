import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, map, Observable, of, switchMap, throwError } from 'rxjs';

import { appConfig } from '../config/app-config';
import {
  AuthErroDto,
  DoisFatoresConfigurarDto,
  DoisFatoresStatusDto,
  DoisFatoresValidarRequestDto,
  DoisFatoresValidarRespostaDto,
  LoginRequestDto,
  LoginRespostaDto,
  NovaSenhaRequestDto,
  ResetarSenhaRequestDto
} from './auth.dto';

export type AuthEstado = 'anonimo' | 'autenticado';

/** Resultado do login para a tela decidir a próxima etapa. */
export type AuthLoginResultado =
  | { tipo: 'autenticado' }
  | { tipo: 'senha-temporaria'; tokenTemporario: string }
  /** Falta o código do autenticador; `configurado: false` = primeiro acesso (QR code). */
  | { tipo: 'dois-fatores'; tokenTemporario: string; configurado: boolean };

/** Token da sessão (fora do prefixo `workspace.v1.` das abas). */
const CHAVE_TOKEN = 'workspace.auth.token';

/** Chave usada para avisar outras abas do navegador sobre o logout. */
const CANAL_LOGOUT = 'workspace.logout';

/** Canal entre as abas do Workspace para compartilhar a sessão (BroadcastChannel). */
const CANAL_SESSAO = 'workspace.sessao';

/** Quanto a aba nova espera as outras responderem com o token. */
const ESPERA_SESSAO_MS = 300;

type MensagemSessao =
  | { tipo: 'pedir-token' }
  | { tipo: 'token'; token: string };

/**
 * Sessão do usuário:
 *
 * - Login pelo `POST /api/WorkspaceLogin`, que devolve o JWT (mesmo token
 *   do TokenController, válido para toda a API).
 * - O token fica no `sessionStorage`: o F5 não desloga e fechar todas as
 *   abas do Workspace encerra a sessão.
 * - Uma aba nova pede o token às abas já abertas (BroadcastChannel), então
 *   abrir o Workspace em outra guia não pede login de novo. Um login feito
 *   numa aba também entra nas abas que estavam na tela de login.
 * - Vai em `Authorization: Bearer` (interceptor). Sem cookie, então o CORS
 *   "CorsWithoutCredentials" da API já atende.
 * - Quando o token vence (`exp` do JWT) ou a API responde 401, a sessão
 *   acaba e o usuário volta para o login.
 */
@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly urlLogin = `${appConfig.apiUrl}/api/WorkspaceLogin`;

  private readonly _accessToken = signal<string | null>(null);
  private timerExpiracao: ReturnType<typeof setTimeout> | null = null;

  readonly estado = computed<AuthEstado>(() => this._accessToken() ? 'autenticado' : 'anonimo');

  private readonly canal = criarCanal();

  /** Enquanto `restaurar()` espera as outras abas, as respostas vão só para ele. */
  private restaurando = false;

  constructor() {
    // Logout em outra aba: esta aba volta para o login também.
    window.addEventListener('storage', evento => {
      if (evento.key === CANAL_LOGOUT && evento.newValue && this._accessToken()) {
        this.encerrarLocalmente();
      }
    });

    this.canal?.addEventListener('message', evento => this.aoReceberDoCanal(evento.data as MensagemSessao));
  }

  /** Token atual (usado pelo interceptor). */
  accessToken(): string | null {
    return this._accessToken();
  }

  /** Expiração do token atual (`exp` do JWT, em segundos desde 1970), ou `null`. */
  expiracao(): number | null {
    const token = this._accessToken();
    return token ? lerExp(token) : null;
  }

  /** URLs de login/senha (o interceptor não mexe nelas). */
  ehUrlAuth(url: string): boolean {
    return url.startsWith(this.urlLogin);
  }

  /**
   * Antes do app iniciar: recupera o token salvo na aba, se ainda for válido.
   * Sem token (aba nova), pede às outras abas do Workspace.
   */
  async restaurar(): Promise<void> {
    const token = lerToken();

    if (token && segundosRestantes(token) > 0) {
      this.iniciarSessao(token);
      return;
    }

    removerToken();

    this.restaurando = true;
    const tokenDeOutraAba = await this.pedirTokenAsOutrasAbas();
    this.restaurando = false;

    if (tokenDeOutraAba) {
      this.iniciarSessao(tokenDeOutraAba);
    }
  }

  /** POST /api/WorkspaceLogin. Erros chegam como `Error` com a mensagem para a tela. */
  entrar(login: string, senha: string): Observable<AuthLoginResultado> {
    const body: LoginRequestDto = { login: login.trim(), senha };

    return this.http.post<LoginRespostaDto>(this.urlLogin, body).pipe(
      catchError(erro => throwError(() => new Error(this.mensagemDe(erro, 'Login ou senha inválidos.')))),
      switchMap(resposta => {
        if (!resposta?.accessToken) {
          return throwError(() => new Error('Resposta da API sem accessToken.'));
        }

        if (resposta.senhaTemporaria) {
          // Ainda não entra: o token só é usado para definir a nova senha.
          return of({ tipo: 'senha-temporaria' as const, tokenTemporario: resposta.accessToken });
        }

        return this.concluirLogin(resposta.accessToken, resposta);
      })
    );
  }

  /**
   * POST /api/WorkspaceLogin/NovaSenha com o token da senha temporária.
   * A resposta tem o mesmo formato do login; depois segue como um login normal
   * (pode pedir a verificação em duas etapas).
   */
  definirNovaSenha(tokenTemporario: string, senhaTemporaria: string, novaSenha: string): Observable<AuthLoginResultado> {
    const body: NovaSenhaRequestDto = { senhaAtual: senhaTemporaria, novaSenha };

    return this.http
      .post<LoginRespostaDto | null>(`${this.urlLogin}/NovaSenha`, body, { headers: this.bearer(tokenTemporario) })
      .pipe(
        catchError(erro =>
          throwError(() => new Error(this.mensagemDe(erro, 'Não foi possível salvar a nova senha. Tente novamente.')))
        ),
        // A API responde igual ao login (token ou ticket + exigeDoisFatores).
        // Sem corpo, segue com o token da senha temporária, como antes.
        switchMap(resposta =>
          resposta?.accessToken
            ? this.concluirLogin(resposta.accessToken, resposta)
            : this.concluirLogin(tokenTemporario, null)
        )
      );
  }

  // ---------------------------------------------------------------------
  // Verificação em duas etapas (aplicativo autenticador, TOTP)
  // ---------------------------------------------------------------------

  /** Primeiro acesso: gera a chave e o QR code do autenticador. */
  configurarDoisFatores(tokenTemporario: string): Observable<DoisFatoresConfigurarDto> {
    return this.http
      .post<DoisFatoresConfigurarDto>(`${this.urlLogin}/DoisFatores/Configurar`, {}, { headers: this.bearer(tokenTemporario) })
      .pipe(
        catchError(erro =>
          throwError(() => new Error(this.mensagemDe(erro, 'Não foi possível gerar o QR code. Tente novamente.')))
        )
      );
  }

  /**
   * Confere o código de 6 dígitos. Certo: inicia a sessão com o token
   * definitivo. Errado: erro com a mensagem "Código inválido".
   */
  validarCodigo(tokenTemporario: string, codigo: string): Observable<void> {
    const body: DoisFatoresValidarRequestDto = { codigo };

    return this.http
      .post<DoisFatoresValidarRespostaDto | null>(`${this.urlLogin}/DoisFatores/Validar`, body, {
        headers: this.bearer(tokenTemporario)
      })
      .pipe(
        map(resposta => this.entrarCom(resposta?.accessToken || tokenTemporario)),
        catchError(erro => {
          const invalido = erro instanceof HttpErrorResponse && [400, 401, 422].includes(erro.status);
          return throwError(() => new Error(invalido ? 'Código inválido' : this.mensagemDe(erro, 'Não foi possível validar o código.')));
        })
      );
  }

  /**
   * Termina o login: se a verificação em duas etapas for exigida, devolve
   * `dois-fatores` (sem iniciar a sessão); senão, entra.
   *
   * Aceita os dois formatos combinados com a API:
   * 1. `exigeDoisFatores` / `doisFatoresConfigurado` na resposta do login;
   * 2. sem esses campos, `GET /DoisFatores` (404 = ainda não existe: entra).
   */
  private concluirLogin(token: string, resposta: LoginRespostaDto | null): Observable<AuthLoginResultado> {
    const status$: Observable<DoisFatoresStatusDto> =
      typeof resposta?.exigeDoisFatores === 'boolean'
        ? of({ exige: resposta.exigeDoisFatores, configurado: resposta.doisFatoresConfigurado ?? false })
        : this.http.get<DoisFatoresStatusDto | null>(`${this.urlLogin}/DoisFatores`, { headers: this.bearer(token) }).pipe(
          map(status => ({ exige: !!status?.exige, configurado: !!status?.configurado })),
          catchError(erro =>
            erro instanceof HttpErrorResponse && erro.status === 404
              ? of({ exige: false, configurado: false })
              : throwError(() => new Error(this.mensagemDe(erro, 'Não foi possível concluir o login. Tente novamente.')))
          )
        );

    return status$.pipe(
      map(status => {
        if (status.exige) {
          return { tipo: 'dois-fatores' as const, tokenTemporario: token, configurado: status.configurado };
        }

        this.entrarCom(token);
        return { tipo: 'autenticado' as const };
      })
    );
  }

  private entrarCom(token: string): void {
    this.iniciarSessao(token);
    this.anunciarToken(token);
  }

  private bearer(token: string): HttpHeaders {
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  /** "Esqueci minha senha": POST /api/WorkspaceLogin/ResetarSenha. */
  solicitarRedefinicao(loginOuEmail: string): Observable<void> {
    const body: ResetarSenhaRequestDto = { loginOuEmail: loginOuEmail.trim() };

    return this.http.post<void>(`${this.urlLogin}/ResetarSenha`, body).pipe(
      catchError(erro =>
        throwError(() => new Error(this.mensagemDe(erro, 'Não foi possível enviar a solicitação. Tente novamente.')))
      )
    );
  }

  /**
   * Sair: apaga o token, avisa as outras abas e recarrega no login, o que
   * limpa toda a memória do app (abas, menus, favoritos, perfil).
   */
  sair(): void {
    try {
      localStorage.setItem(CANAL_LOGOUT, Date.now().toString());
      localStorage.removeItem(CANAL_LOGOUT);
    } catch {
      // Sem storage: as outras abas saem quando o token vencer.
    }

    this.encerrarLocalmente();
  }

  /** Sessão encerrada (logout, token vencido, 401): volta ao login. */
  encerrarLocalmente(): void {
    this.limpar();

    try {
      sessionStorage.clear();
    } catch {
      // Nada a limpar.
    }

    window.location.hash = '#/login';
    window.location.reload();
  }

  // ---------------------------------------------------------------------
  // Sessão compartilhada entre abas
  // ---------------------------------------------------------------------

  /** Pergunta às outras abas pelo token; `null` se nenhuma responder a tempo. */
  private pedirTokenAsOutrasAbas(): Promise<string | null> {
    const canal = this.canal;

    if (!canal) {
      return Promise.resolve(null);
    }

    return new Promise(resolve => {
      const aoResponder = (evento: MessageEvent<MensagemSessao>) => {
        const mensagem = evento.data;

        if (mensagem?.tipo === 'token' && segundosRestantes(mensagem.token) > 0) {
          concluir(mensagem.token);
        }
      };

      const timer = setTimeout(() => concluir(null), ESPERA_SESSAO_MS);

      function concluir(token: string | null): void {
        clearTimeout(timer);
        canal!.removeEventListener('message', aoResponder);
        resolve(token);
      }

      canal.addEventListener('message', aoResponder);
      canal.postMessage({ tipo: 'pedir-token' } satisfies MensagemSessao);
    });
  }

  /** Login feito nesta aba: as abas que estão na tela de login entram também. */
  private anunciarToken(token: string): void {
    this.canal?.postMessage({ tipo: 'token', token } satisfies MensagemSessao);
  }

  private aoReceberDoCanal(mensagem: MensagemSessao): void {
    const tokenAtual = this._accessToken();

    // Aba nova pedindo a sessão: responde se esta aba estiver logada.
    if (mensagem?.tipo === 'pedir-token') {
      if (tokenAtual && segundosRestantes(tokenAtual) > 0) {
        this.canal?.postMessage({ tipo: 'token', token: tokenAtual } satisfies MensagemSessao);
      }
      return;
    }

    // Login feito em outra aba: esta aba, se estiver no login, entra também.
    // Recarrega para iniciar o app já autenticado (mesmo caminho do F5).
    if (mensagem?.tipo === 'token' && !tokenAtual && !this.restaurando && segundosRestantes(mensagem.token) > 0) {
      salvarToken(mensagem.token);
      window.location.hash = '#/';
      window.location.reload();
    }
  }

  // ---------------------------------------------------------------------

  private iniciarSessao(token: string): void {
    this._accessToken.set(token);
    salvarToken(token);

    if (this.timerExpiracao) {
      clearTimeout(this.timerExpiracao);
    }

    // setTimeout aceita no máximo ~24,8 dias; acima disso, o 401 encerra.
    const ms = segundosRestantes(token) * 1000;

    if (ms > 0 && ms < 2_147_000_000) {
      this.timerExpiracao = setTimeout(() => this.encerrarLocalmente(), ms);
    }
  }

  private limpar(): void {
    this._accessToken.set(null);
    removerToken();

    if (this.timerExpiracao) {
      clearTimeout(this.timerExpiracao);
      this.timerExpiracao = null;
    }
  }

  private mensagemDe(erro: unknown, padrao: string): string {
    if (!(erro instanceof HttpErrorResponse)) {
      return padrao;
    }

    if (erro.status === 0) {
      return 'Sem conexão com o servidor. Verifique sua internet e tente novamente.';
    }

    const corpo = erro.error as AuthErroDto | string | null;

    // Erro em texto simples (ex.: middleware de exceções).
    if (typeof corpo === 'string' && corpo.length < 200 && !corpo.trimStart().startsWith('<')) {
      return erro.status === 401 ? padrao : corpo;
    }

    if (corpo && typeof corpo === 'object' && (corpo.mensagem || corpo.message)) {
      return (corpo.mensagem || corpo.message)!;
    }

    return padrao;
  }
}

// -----------------------------------------------------------------------
// Armazenamento e leitura do JWT
// -----------------------------------------------------------------------

function criarCanal(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CANAL_SESSAO);
  } catch {
    return null;
  }
}

function lerToken(): string | null {
  try {
    return sessionStorage.getItem(CHAVE_TOKEN);
  } catch {
    return null;
  }
}

function salvarToken(token: string): void {
  try {
    sessionStorage.setItem(CHAVE_TOKEN, token);
  } catch {
    // Sem storage: a sessão vale até o F5.
  }
}

function removerToken(): void {
  try {
    sessionStorage.removeItem(CHAVE_TOKEN);
  } catch {
    // Nada a remover.
  }
}

/** `exp` do JWT (segundos desde 1970), ou `null` se ilegível. */
function lerExp(token: string): number | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '='))) as { exp?: number };
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}

/** Segundos até o `exp` do JWT (0 se vencido ou ilegível). */
function segundosRestantes(token: string): number {
  const exp = lerExp(token);
  return exp ? Math.max(0, Math.floor(exp - Date.now() / 1000)) : 0;
}
