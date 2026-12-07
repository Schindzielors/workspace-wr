/**
 * Contratos de `/api/WorkspaceLogin` (WorkspaceLoginController).
 * camelCase, padrão da API.
 */

/** POST /api/WorkspaceLogin */
export interface LoginRequestDto {
  /** Login ou e-mail. */
  login: string;
  senha: string;
}

/** POST /api/WorkspaceLogin (resposta 200) */
export interface LoginRespostaDto {
  accessToken: string;

  /** Segundos até expirar (TokenSettings:Seconds). A validade usada é o `exp` do JWT. */
  expiraEm: number;

  /** Senha temporária: precisa definir uma nova antes de entrar. */
  senhaTemporaria: boolean;

  /** Ainda não usado (fluxo de primeiro acesso). */
  primeiroAcesso: boolean;

  /**
   * Verificação em duas etapas (opção 1: vem no próprio login).
   * Quando `exigeDoisFatores` é true, o `accessToken` é provisório: só serve
   * para as chamadas de `/DoisFatores` e o login só termina depois do código.
   * Se os campos não vierem, o front pergunta em `GET /DoisFatores` (opção 2).
   */
  exigeDoisFatores?: boolean;

  /** O usuário já configurou o aplicativo autenticador (false = primeiro acesso). */
  doisFatoresConfigurado?: boolean;
}

/**
 * GET /api/WorkspaceLogin/DoisFatores (opção 2, com o Bearer do login).
 * 404 = método ainda não existe: o front segue sem verificação.
 */
export interface DoisFatoresStatusDto {
  exige: boolean;
  configurado: boolean;
}

/** POST /api/WorkspaceLogin/DoisFatores/Configurar (resposta): primeiro acesso. */
export interface DoisFatoresConfigurarDto {
  /** Chave secreta em Base32, para digitar no app ("Não consegue escanear?"). */
  chave: string;

  /** QR code pronto como imagem: `data:image/png;base64,...` (ou SVG em data URL). */
  qrCode: string;
}

/** POST /api/WorkspaceLogin/DoisFatores/Validar */
export interface DoisFatoresValidarRequestDto {
  /** Código de 6 dígitos do aplicativo. */
  codigo: string;
}

/**
 * Resposta do Validar: o token definitivo da sessão. Se não vier
 * `accessToken`, o front usa o mesmo token do login.
 */
export interface DoisFatoresValidarRespostaDto {
  accessToken?: string;
  expiraEm?: number;
}

/**
 * POST /api/WorkspaceLogin/NovaSenha (com o Bearer da senha temporária).
 * Resposta: mesmo formato de LoginRespostaDto (token definitivo, ou ticket +
 * exigeDoisFatores quando precisa do código).
 */
export interface NovaSenhaRequestDto {
  /** Senha temporária digitada no login. */
  senhaAtual: string;
  novaSenha: string;
}

/** POST /api/WorkspaceLogin/ResetarSenha */
export interface ResetarSenhaRequestDto {
  loginOuEmail: string;
}

/** Corpo dos erros da API. */
export interface AuthErroDto {
  mensagem?: string;
  message?: string;
}
