import { BrowserHistory } from "./history.js";
import { parseQuery, serializeQuery } from "./query.js";
import type {
  FlatRouteNames, HistoryAdapter, MatchResult, MatchedRoute, NavigateOptions,
  RouteDef, RouteMap, RouterDefinition,
} from "./types.js";

export interface RouterOptions<Ctx = unknown> {
  history?: HistoryAdapter;
  /** Permissões do usuário atual (ex.: claims/roles do Zitadel). */
  getPermissions?: () => ReadonlySet<string> | readonly string[];
  context?: Ctx;
  /** O front programa o destino do notFound: nome de rota, URL ou handler. */
  notFound?: string | ((url: string) => string | void);
  /** O front programa o destino quando falta permissão (ex.: login/home). */
  onForbidden?: string | ((match: MatchResult) => string | void);
  viewTransitions?: boolean;
  scrollRestoration?: boolean;
  onNavigate?: (match: MatchResult) => void;
}

interface FlatRoute {
  name: string;
  def: RouteDef;
  chain: { name: string; def: RouteDef }[];
  /** paths completos por locale */
  paths: Record<string, string>;
  requiredPermissions: readonly string[];
}

const trim = (p: string) => p.replace(/^\/+|\/+$/g, "");

export function defineRoutes<L extends string, R extends RouteMap<L>>(
  def: RouterDefinition<L, R>,
): RouterDefinition<L, R> {
  return def;
}

export class JuneeRouter<L extends string, R extends RouteMap<L>, Ctx = unknown> {
  private flat = new Map<string, FlatRoute>();
  private listeners = new Set<(m: MatchResult) => void>();
  private history: HistoryAdapter;
  private scrollPositions = new Map<string, number>();
  private prefetched = new Map<string, Promise<unknown>>();
  current: MatchResult;

  constructor(
    private definition: RouterDefinition<L, R>,
    private options: RouterOptions<Ctx> = {},
  ) {
    this.history = options.history ?? new BrowserHistory();
    this.flatten(definition.routes, [], {}, undefined, "");
    this.current = this.match(this.history.getUrl());
    this.history.listen((url) => {
      void this.apply(url, { fromHistory: true });
    });
    if (options.scrollRestoration !== false && typeof history !== "undefined") {
      try { history.scrollRestoration = "manual"; } catch { /* ambiente sem DOM */ }
    }
  }

  private flatten(
    routes: RouteMap<L>,
    chain: { name: string; def: RouteDef }[],
    parentPaths: Record<string, string>,
    inheritedPermissions: readonly string[] | undefined,
    prefix: string,
  ): void {
    for (const [key, def] of Object.entries(routes)) {
      const name = prefix ? `${prefix}.${key}` : key;
      const paths: Record<string, string> = {};
      for (const locale of this.definition.locales) {
        const own = trim(def.path[locale] ?? def.path[this.definition.defaultLocale] ?? "");
        const parent = parentPaths[locale] ?? "";
        paths[locale] = [parent, own].filter(Boolean).join("/");
      }
      // Herança de permissão: replica do pai; definir substitui (exceção);
      // "extend" soma. undefined em toda a cadeia = público.
      let required: readonly string[];
      if (def.permissions === undefined) required = inheritedPermissions ?? [];
      else if (def.permissionMode === "extend")
        required = [...new Set([...(inheritedPermissions ?? []), ...def.permissions])];
      else required = def.permissions;

      const myChain = [...chain, { name, def: def as RouteDef }];
      this.flat.set(name, { name, def: def as RouteDef, chain: myChain, paths, requiredPermissions: required });
      if (def.children) {
        this.flatten(def.children as RouteMap<L>, myChain, paths, required, name);
      }
    }
  }

  private permissions(): ReadonlySet<string> {
    const p = this.options.getPermissions?.() ?? [];
    return p instanceof Set ? p : new Set(p);
  }

  /** Casa uma URL com as rotas. Não navega. */
  match(url: string): MatchResult {
    const [pathname, search = ""] = url.split(/(?=[?#])/);
    const segments = trim(pathname).split("/").filter(Boolean).map(decodeURIComponent);
    let locale: string = this.definition.defaultLocale;
    let rest = segments;
    if (this.definition.localePrefix !== false && segments.length && (this.definition.locales as readonly string[]).includes(segments[0])) {
      locale = segments[0];
      rest = segments.slice(1);
    }
    const path = rest.join("/");

    // Raiz "/" (ou "/pt", "/en") é a home do app.
    let best: { route: FlatRoute; params: Record<string, string>; score: number } | null = null;
    for (const route of this.flat.values()) {
      const template = route.paths[locale] ?? route.paths[this.definition.defaultLocale] ?? "";
      const params = matchTemplate(template, path);
      if (!params) continue;
      // Mais segmentos estáticos e cadeia mais profunda vencem.
      const score = template.split("/").filter((s) => s && !s.startsWith(":") && s !== "*").length * 10
        + route.chain.length;
      if (!best || score > best.score) best = { route, params, score };
    }

    if (!best) {
      return {
        status: "notFound", locale, chain: [], name: null, params: {},
        query: parseQuery(undefined, search), requiredPermissions: [], url,
      };
    }
    const { route, params } = best;
    const leaf = route.chain[route.chain.length - 1];
    const query = parseQuery(leaf.def.query, search);
    const granted = this.permissions();
    const forbidden = route.requiredPermissions.some((p) => !granted.has(p));
    const chain: MatchedRoute[] = route.chain.map((c) => ({ name: c.name, def: c.def, params }));
    return {
      status: forbidden ? "forbidden" : "matched",
      locale, chain, name: route.name, params, query,
      requiredPermissions: route.requiredPermissions, url,
    };
  }

  /** Monta a URL de uma rota (link compartilhável, com estado na query). */
  href(name: FlatRouteNames<R> | string, opts: NavigateOptions = {}): string {
    const route = this.flat.get(name);
    if (!route) throw new Error(`[junee] rota desconhecida: ${name}`);
    const locale = opts.locale ?? this.current?.locale ?? this.definition.defaultLocale;
    const template = route.paths[locale] ?? route.paths[this.definition.defaultLocale] ?? "";
    const path = template.split("/").filter(Boolean).map((seg) => {
      if (seg.startsWith(":")) {
        const key = seg.slice(1);
        const value = opts.params?.[key];
        if (value === undefined) throw new Error(`[junee] parâmetro ausente "${key}" para ${name}`);
        return encodeURIComponent(String(value));
      }
      return seg;
    }).join("/");
    const prefix = this.definition.localePrefix === false ? "" : `/${locale}`;
    const leaf = route.chain[route.chain.length - 1];
    const query = serializeQuery(leaf.def.query, opts.query ?? {});
    return `${prefix}${path ? `/${path}` : ""}${query}` || "/";
  }

  async navigate(name: FlatRouteNames<R> | string, opts: NavigateOptions = {}): Promise<MatchResult> {
    const url = this.href(name, opts);
    return this.navigateToUrl(url, opts);
  }

  async navigateToUrl(url: string, opts: NavigateOptions = {}): Promise<MatchResult> {
    const match = this.match(url);
    const redirected = await this.resolveGuards(match);
    if (redirected) return this.navigateToUrl(redirected, { ...opts, replace: true });
    this.saveScroll();
    if (opts.replace) this.history.replace(url, opts.state);
    else this.history.push(url, opts.state);
    return this.commit(match, opts);
  }

  /** Atualiza só a query (estado na URL) sem recarregar nem empilhar histórico por padrão. */
  async setQuery(partial: Record<string, unknown>, opts: { replace?: boolean } = {}): Promise<MatchResult> {
    if (!this.current.name) return this.current;
    const query = { ...this.current.query, ...partial };
    const url = this.href(this.current.name, {
      params: this.current.params, query, locale: this.current.locale,
    });
    return this.navigateToUrl(url, { replace: opts.replace !== false });
  }

  back(): void { this.history.back(); }
  forward(): void { this.history.forward(); }

  subscribe(cb: (m: MatchResult) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Prefetch do loader da rota (hover/idle) — lazy sem custo na navegação. */
  prefetch(name: FlatRouteNames<R> | string): Promise<unknown> | undefined {
    const route = this.flat.get(name);
    const load = route?.chain[route.chain.length - 1].def.load;
    if (!load) return undefined;
    if (!this.prefetched.has(name)) this.prefetched.set(name, load());
    return this.prefetched.get(name);
  }

  /** Intercepta cliques em <a href> internos: navegação SPA, externos intactos. */
  interceptLinks(root: ParentNode = document): () => void {
    const onClick = (e: Event) => {
      const me = e as MouseEvent;
      if (me.defaultPrevented || me.button !== 0 || me.metaKey || me.ctrlKey || me.shiftKey || me.altKey) return;
      const anchor = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, location.href);
      if (url.origin !== location.origin) return;
      e.preventDefault();
      void this.navigateToUrl(url.pathname + url.search + url.hash);
    };
    const onHover = (e: Event) => {
      const anchor = (e.target as Element).closest?.("[data-junee-prefetch]") as HTMLElement | null;
      if (anchor?.dataset.juneePrefetch) void this.prefetch(anchor.dataset.juneePrefetch);
    };
    root.addEventListener("click", onClick);
    root.addEventListener("mouseover", onHover);
    return () => {
      root.removeEventListener("click", onClick);
      root.removeEventListener("mouseover", onHover);
    };
  }

  private async apply(url: string, opts: NavigateOptions & { fromHistory?: boolean }): Promise<MatchResult> {
    const match = this.match(url);
    // Caminho rápido síncrono (voltar/avançar sem guards): commit imediato.
    if (match.status === "matched" && !match.chain.some((c) => c.def.guard)) {
      return this.commit(match, opts);
    }
    const redirected = await this.resolveGuards(match);
    if (redirected) return this.navigateToUrl(redirected, { replace: true });
    return this.commit(match, opts);
  }

  /** notFound/forbidden/guards: quem programa o destino é o front. */
  private async resolveGuards(match: MatchResult): Promise<string | null> {
    if (match.status === "notFound") {
      const nf = this.options.notFound;
      if (typeof nf === "string") return this.href(nf, { locale: match.locale });
      return nf?.(match.url) ?? null; // sem handler: fica no notFound p/ o front renderizar
    }
    if (match.status === "forbidden") {
      const fb = this.options.onForbidden;
      if (typeof fb === "string") return this.href(fb, { locale: match.locale });
      return fb?.(match) ?? null;
    }
    for (const entry of match.chain) {
      if (!entry.def.guard) continue;
      const result = await entry.def.guard({
        routeName: entry.name, locale: match.locale, params: match.params,
        query: match.query, permissions: this.permissions(),
        context: this.options.context as Ctx,
      });
      if (result === false) return this.href(this.definition.home ?? match.name!, { locale: match.locale });
      if (typeof result === "string") return result;
      if (result && typeof result === "object" && "redirect" in result) return result.redirect;
    }
    return null;
  }

  private saveScroll(): void {
    if (typeof scrollY === "number") this.scrollPositions.set(this.history.key, scrollY);
  }

  private commit(match: MatchResult, opts: NavigateOptions & { fromHistory?: boolean }): MatchResult {
    const render = () => {
      this.current = match;
      for (const cb of this.listeners) cb(match);
      this.options.onNavigate?.(match);
      if (this.options.scrollRestoration !== false && typeof scrollTo === "function") {
        const y = opts.fromHistory ? (this.scrollPositions.get(this.history.key) ?? 0) : 0;
        scrollTo(0, y);
      }
    };
    const useTransition = opts.viewTransition ?? this.options.viewTransitions ?? true;
    const doc = globalThis.document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    } | undefined;
    if (useTransition && doc?.startViewTransition && !opts.fromHistory) {
      doc.startViewTransition(render);
    } else {
      render();
    }
    return match;
  }
}

function matchTemplate(template: string, path: string): Record<string, string> | null {
  const tSegs = template.split("/").filter(Boolean);
  const pSegs = path.split("/").filter(Boolean);
  const params: Record<string, string> = {};
  for (let i = 0; i < tSegs.length; i++) {
    const t = tSegs[i];
    if (t === "*") {
      params["*"] = pSegs.slice(i).join("/");
      return params;
    }
    if (i >= pSegs.length) return null;
    if (t.startsWith(":")) params[t.slice(1)] = pSegs[i];
    else if (t !== pSegs[i]) return null;
  }
  return tSegs.length === pSegs.length ? params : null;
}

export function createRouter<L extends string, R extends RouteMap<L>, Ctx = unknown>(
  definition: RouterDefinition<L, R>,
  options?: RouterOptions<Ctx>,
): JuneeRouter<L, R, Ctx> {
  return new JuneeRouter(definition, options);
}
