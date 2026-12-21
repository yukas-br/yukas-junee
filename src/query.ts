import type { QueryCodec, QuerySchema, QueryValues } from "./types.js";

/** Codecs tipados de query string — estado na URL, compartilhável por link. */
export const q = {
  string(defaultValue?: string): QueryCodec<string | undefined> {
    return {
      defaultValue,
      parse: (raw) => raw ?? defaultValue,
      serialize: (v) => (v == null || v === defaultValue ? null : v),
    };
  },
  number(defaultValue?: number): QueryCodec<number | undefined> {
    return {
      defaultValue,
      parse: (raw) => {
        if (raw == null) return defaultValue;
        const n = Number(raw.replace(",", "."));
        return Number.isFinite(n) ? n : defaultValue;
      },
      serialize: (v) => (v == null || v === defaultValue ? null : String(v)),
    };
  },
  int(defaultValue?: number): QueryCodec<number | undefined> {
    const base = q.number(defaultValue);
    return {
      defaultValue,
      parse: (raw) => {
        const n = base.parse(raw);
        return n == null ? undefined : Math.trunc(n);
      },
      serialize: (v) => base.serialize(v == null ? v : Math.trunc(v)),
    };
  },
  boolean(defaultValue = false): QueryCodec<boolean> {
    return {
      defaultValue,
      parse: (raw) => (raw == null ? defaultValue : raw === "1" || raw === "true"),
      serialize: (v) => (v === defaultValue ? null : v ? "1" : "0"),
    };
  },
  enum<const T extends readonly string[]>(values: T, defaultValue: T[number]): QueryCodec<T[number]> {
    return {
      defaultValue,
      parse: (raw) => (raw != null && (values as readonly string[]).includes(raw) ? (raw as T[number]) : defaultValue),
      serialize: (v) => (v === defaultValue ? null : v),
    };
  },
  list<T>(item: QueryCodec<T>, separator = ","): QueryCodec<T[]> {
    return {
      defaultValue: [],
      parse: (raw) => (raw ? raw.split(separator).map((s) => item.parse(s)) : []),
      serialize: (v) => {
        if (!v?.length) return null;
        const parts = v.map((x) => item.serialize(x)).filter((s): s is string => s != null);
        return parts.length ? parts.join(separator) : null;
      },
    };
  },
};

export function parseQuery<S extends QuerySchema>(
  schema: S | undefined,
  search: string,
): QueryValues<S> {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const out: Record<string, unknown> = {};
  if (schema) {
    for (const [key, codec] of Object.entries(schema)) {
      out[key] = codec.parse(params.get(key));
    }
  }
  // Chaves fora do schema são preservadas como string (estado ad-hoc).
  for (const [key, value] of params) {
    if (!(key in out)) out[key] = value;
  }
  return out as QueryValues<S>;
}

export function serializeQuery(
  schema: QuerySchema | undefined,
  values: Record<string, unknown>,
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === null) continue;
    const codec = schema?.[key];
    const raw = codec ? codec.serialize(value) : String(value);
    if (raw != null) params.set(key, raw);
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}
