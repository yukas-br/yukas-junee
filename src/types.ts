/** Tipos centrais do Junee. */

export type LocalePaths<L extends string> = Partial<Record<L, string>> & Record<string, string>;

/** Extrai nomes de parâmetros de um template de path: "intencoes/:id" -> "id". */
export type ExtractParams<Path extends string> =
  Path extends `${string}:${infer Param}/${infer Rest}`
    ? Param | ExtractParams<Rest>
    : Path extends `${string}:${infer Param}`
      ? Param
      : never;

export type ParamsOf<Path extends string> = [ExtractParams<Path>] extends [never]
  ? Record<never, never>
  : Record<ExtractParams<Path>, string>;

/** Codec de um valor de query string, com tipo e padrão. */
export interface QueryCodec<T> {
  readonly defaultValue: T | undefined;
  parse(raw: string | null): T;
  serialize(value: T): string | null; // null = omitir da URL
}

export type QuerySchema = Record<string, QueryCodec<unknown>>;

export type QueryValues<S extends QuerySchema> = {
  [K in keyof S]: S[K] extends QueryCodec<infer T> ? T : never;
};

export type GuardResult = boolean | string | { redirect: string } | void;
export type Guard<Ctx = unknown> = (ctx: GuardContext<Ctx>) => GuardResult | Promise<GuardResult>;

export interface GuardContext<Ctx = unknown> {
  routeName: string;
  locale: string;
  params: Record<string, string>;
  query: Record<string, unknown>;
  permissions: ReadonlySet<string>;
  context: Ctx;
}

export interface RouteDef<L extends string = string, Q extends QuerySchema = QuerySchema> {
  /** Path por locale, sem barra inicial. "" = raiz do locale. Suporta :param e * (splat final). */
  path: LocalePaths<L>;
  /** Schema tipado da query string (estado compartilhável na URL). */
  query?: Q;
  /**
   * Permissões exigidas. Por padrão herda do pai (replica para sub-rotas).
   * Definir aqui substitui o herdado — é a exceção programática:
   * rota pai sem permissão, sub-rota com permissão própria acessível.
   * `permissions: []` = público. `permissionMode: "extend"` soma ao herdado.
   */
  permissions?: readonly string[];
  permissionMode?: "override" | "extend";
  /** Guard assíncrono opcional, roda após a checagem de permissão. */
  guard?: Guard;
  /** Componente (tag) ou loader preguiçoso para prefetch/outlet. */
  component?: string;
  load?: () => Promise<unknown>;
  children?: Record<string, RouteDef<L, QuerySchema>>;
  meta?: Record<string, unknown>;
}

export type RouteMap<L extends string> = Record<string, RouteDef<L, QuerySchema>>;

export interface RouterDefinition<L extends string, R extends RouteMap<L>> {
  locales: readonly L[];
  defaultLocale: L;
  /** Prefixo de locale na URL: /pt/resumo, /en/summary. Raiz "/" é a home. */
  localePrefix?: boolean;
  routes: R;
  /** Rota home (path "") — destino padrão do notFound se o front quiser. */
  home?: keyof R & string;
}

export type RouteNames<R> = Extract<keyof R, string>;

/** Nome achatado com filhos: "vencimentos" | "vencimentos.mes" */
export type FlatRouteNames<R> = {
  [K in RouteNames<R>]: R[K] extends { children: infer C }
    ? K | `${K}.${FlatRouteNames<C>}`
    : K;
}[RouteNames<R>];

export interface MatchedRoute {
  name: string;
  def: RouteDef;
  params: Record<string, string>;
}

export type MatchStatus = "matched" | "notFound" | "forbidden";

export interface MatchResult {
  status: MatchStatus;
  locale: string;
  /** Cadeia da raiz até a folha (vazia em notFound). */
  chain: MatchedRoute[];
  name: string | null;
  params: Record<string, string>;
  query: Record<string, unknown>;
  /** Permissões efetivas exigidas (após herança/exceção). */
  requiredPermissions: readonly string[];
  url: string;
}

export interface NavigateOptions {
  params?: Record<string, string | number>;
  query?: Record<string, unknown>;
  locale?: string;
  replace?: boolean;
  state?: unknown;
  /** Força/desliga view transition nesta navegação. */
  viewTransition?: boolean;
}

export interface HistoryAdapter {
  getUrl(): string;
  push(url: string, state?: unknown): void;
  replace(url: string, state?: unknown): void;
  listen(cb: (url: string, state: unknown) => void): () => void;
  back(): void;
  forward(): void;
  readonly key: string;
}
