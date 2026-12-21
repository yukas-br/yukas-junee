import type { HistoryAdapter } from "./types.js";

let counter = 0;
const nextKey = () => `junee-${++counter}-${Date.now().toString(36)}`;

/** Histórico do navegador: respeita voltar/avançar, refresh e deep link. */
export class BrowserHistory implements HistoryAdapter {
  key: string;
  constructor() {
    const st = (globalThis.history?.state ?? {}) as { __juneeKey?: string };
    this.key = st.__juneeKey ?? nextKey();
    if (!st.__juneeKey) {
      globalThis.history.replaceState({ ...st, __juneeKey: this.key }, "", location.href);
    }
  }
  getUrl(): string {
    return location.pathname + location.search + location.hash;
  }
  push(url: string, state?: unknown): void {
    this.key = nextKey();
    history.pushState({ __juneeKey: this.key, state }, "", url);
  }
  replace(url: string, state?: unknown): void {
    history.replaceState({ __juneeKey: this.key, state }, "", url);
  }
  listen(cb: (url: string, state: unknown) => void): () => void {
    const onPop = (e: PopStateEvent) => {
      const st = (e.state ?? {}) as { __juneeKey?: string; state?: unknown };
      this.key = st.__juneeKey ?? nextKey();
      cb(this.getUrl(), st.state);
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }
  back(): void { history.back(); }
  forward(): void { history.forward(); }
}

/** Histórico em memória — testes, SSR, storybook. */
export class MemoryHistory implements HistoryAdapter {
  private stack: { url: string; state?: unknown; key: string }[];
  private index = 0;
  private listeners = new Set<(url: string, state: unknown) => void>();
  constructor(initial = "/") {
    this.stack = [{ url: initial, key: nextKey() }];
  }
  get key(): string { return this.stack[this.index].key; }
  getUrl(): string { return this.stack[this.index].url; }
  push(url: string, state?: unknown): void {
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push({ url, state, key: nextKey() });
    this.index++;
  }
  replace(url: string, state?: unknown): void {
    this.stack[this.index] = { url, state, key: this.key };
  }
  listen(cb: (url: string, state: unknown) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  back(): void {
    if (this.index > 0) { this.index--; this.emit(); }
  }
  forward(): void {
    if (this.index < this.stack.length - 1) { this.index++; this.emit(); }
  }
  private emit(): void {
    const cur = this.stack[this.index];
    for (const cb of this.listeners) cb(cur.url, cur.state);
  }
}
