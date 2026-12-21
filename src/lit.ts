import type { JuneeRouter } from "./router.js";
import type { MatchResult, NavigateOptions, RouteMap } from "./types.js";

/**
 * Adaptador Lit/Web Components — zero dependência: o controller satisfaz
 * estruturalmente o ReactiveController do Lit sem importar o Lit.
 */
export interface ReactiveControllerHost {
  addController(controller: unknown): void;
  requestUpdate(): void;
}

export class RouterController<L extends string, R extends RouteMap<L>> {
  match: MatchResult;
  private unsubscribe?: () => void;
  constructor(
    private host: ReactiveControllerHost,
    readonly router: JuneeRouter<L, R>,
  ) {
    host.addController(this);
    this.match = router.current;
  }
  hostConnected(): void {
    this.match = this.router.current;
    this.unsubscribe = this.router.subscribe((m) => {
      this.match = m;
      this.host.requestUpdate();
    });
  }
  hostDisconnected(): void {
    this.unsubscribe?.();
  }
  get locale(): string { return this.match.locale; }
  get params(): Record<string, string> { return this.match.params; }
  get query(): Record<string, unknown> { return this.match.query; }
  isActive(name: string): boolean {
    return this.match.chain.some((c) => c.name === name);
  }
}

/** Registra <junee-link> e <junee-outlet> ligados a um router. */
export function defineJuneeElements<L extends string, R extends RouteMap<L>>(
  router: JuneeRouter<L, R>,
): void {
  if (typeof customElements === "undefined") return;

  if (!customElements.get("junee-link")) {
    class JuneeLink extends HTMLElement {
      static observedAttributes = ["to", "locale"];
      connectedCallback(): void { this.render(); }
      attributeChangedCallback(): void { this.render(); }
      private render(): void {
        const to = this.getAttribute("to") ?? "";
        const locale = this.getAttribute("locale") ?? undefined;
        let href = "#";
        try { href = router.href(to, { locale }); } catch { /* rota inválida: link inerte */ }
        const active = router.current.chain.some((c) => c.name === to);
        this.innerHTML = "";
        const a = document.createElement("a");
        a.href = href;
        a.dataset.juneePrefetch = to;
        if (active) a.setAttribute("aria-current", "page");
        a.append(...[...this.childNodes].filter((n) => n !== a));
        // Reaproveita o conteúdo original como filhos do <a>.
        this.append(a);
        a.addEventListener("click", (e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          const opts: NavigateOptions = { locale };
          void router.navigate(to, opts);
        });
        a.addEventListener("mouseenter", () => void router.prefetch(to));
      }
    }
    customElements.define("junee-link", JuneeLink);
  }

  if (!customElements.get("junee-outlet")) {
    class JuneeOutlet extends HTMLElement {
      private unsubscribe?: () => void;
      connectedCallback(): void {
        this.render(router.current);
        this.unsubscribe = router.subscribe((m) => this.render(m));
      }
      disconnectedCallback(): void { this.unsubscribe?.(); }
      private render(match: MatchResult): void {
        const leaf = match.chain[match.chain.length - 1];
        const tag = leaf?.def.component;
        this.innerHTML = "";
        if (match.status !== "matched" || !tag) {
          const slot = document.createElement("slot");
          slot.name = match.status === "notFound" ? "not-found" : "forbidden";
          this.append(slot);
          return;
        }
        const el = document.createElement(tag) as HTMLElement & Record<string, unknown>;
        el.params = match.params;
        el.query = match.query;
        el.locale = match.locale;
        this.append(el);
        if (leaf.def.load) void router.prefetch(match.name!);
      }
    }
    customElements.define("junee-outlet", JuneeOutlet);
  }
}
