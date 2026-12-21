import { test } from "node:test";
import assert from "node:assert/strict";
import { createRouter, defineRoutes, MemoryHistory, q } from "../src/index.js";

// Rotas do Kakeibo como exemplo real (integração na v0.2.0 do app).
const definition = defineRoutes({
  locales: ["pt", "en"] as const,
  defaultLocale: "pt",
  home: "home",
  routes: {
    home: { path: { pt: "", en: "" } },
    resumo: { path: { pt: "resumo", en: "summary" } },
    simulador: {
      path: { pt: "simulador", en: "simulator" },
      query: {
        parcelas: q.int(12),
        taxaCartao: q.number(2.99),
        taxaConsolidado: q.number(1.79),
        prazo: q.int(36),
        incluirFatura: q.boolean(false),
      },
    },
    intencoes: {
      path: { pt: "intencoes", en: "intentions" },
      children: {
        detalhe: { path: { pt: ":id", en: ":id" } },
      },
    },
    vencimentos: {
      path: { pt: "vencimentos", en: "due-dates" },
      children: {
        mes: { path: { pt: ":ano/:mes", en: ":ano/:mes" } },
      },
    },
    conexao: {
      path: { pt: "conexao", en: "connection" },
      permissions: ["admin"],
      children: {
        // Exceção: pai exige admin, sub-rota pública para a esposa ver status.
        status: { path: { pt: "status", en: "status" }, permissions: [] },
        bancos: { path: { pt: "bancos", en: "banks" } }, // herda admin
      },
    },
    exportar: { path: { pt: "exportar", en: "export" }, permissions: ["admin"] },
  },
});

function makeRouter(initial = "/", permissions: string[] = []) {
  const history = new MemoryHistory(initial);
  const router = createRouter(definition, {
    history,
    getPermissions: () => permissions,
    notFound: "home",
    viewTransitions: false,
    scrollRestoration: false,
  });
  return { router, history };
}

test("raiz é a home; locale na URL traduz o path", () => {
  const { router } = makeRouter("/");
  assert.equal(router.current.name, "home");
  assert.equal(router.match("/pt/resumo").name, "resumo");
  assert.equal(router.match("/en/summary").name, "resumo");
  assert.equal(router.match("/en/summary").locale, "en");
  assert.equal(router.href("resumo", { locale: "en" }), "/en/summary");
  assert.equal(router.href("home", { locale: "pt" }), "/pt");
});

test("sub-rotas com params tipados na URL", () => {
  const { router } = makeRouter();
  const m = router.match("/pt/vencimentos/2026/12");
  assert.equal(m.name, "vencimentos.mes");
  assert.deepEqual(m.params, { ano: "2026", mes: "12" });
  assert.equal(m.chain.length, 2);
  assert.equal(
    router.href("vencimentos.mes", { params: { ano: 2026, mes: 12 } }),
    "/pt/vencimentos/2026/12",
  );
  assert.throws(() => router.href("intencoes.detalhe"), /parâmetro ausente/);
});

test("estado na URL: query tipada, defaults omitidos, link compartilhável", async () => {
  const { router } = makeRouter("/pt/simulador?taxaCartao=9.42&prazo=24&incluirFatura=1");
  assert.equal(router.current.query.taxaCartao, 9.42);
  assert.equal(router.current.query.prazo, 24);
  assert.equal(router.current.query.incluirFatura, true);
  assert.equal(router.current.query.parcelas, 12); // default
  await router.setQuery({ taxaCartao: 2.99 }); // volta ao default: some da URL
  assert.equal(router.current.url.includes("taxaCartao"), false);
  assert.equal(router.current.url.includes("prazo=24"), true);
  assert.equal(
    router.href("simulador", { query: { taxaCartao: 9.42, prazo: 36 } }),
    "/pt/simulador?taxaCartao=9.42",
  );
});

test("permissão herda para sub-rotas; exceção programática libera a sub-rota", () => {
  const esposa = makeRouter("/", ["esposa"]).router;
  assert.equal(esposa.match("/pt/conexao").status, "forbidden");
  assert.equal(esposa.match("/pt/conexao/bancos").status, "forbidden"); // herdou admin
  assert.equal(esposa.match("/pt/conexao/status").status, "matched"); // exceção
  assert.equal(esposa.match("/pt/resumo").status, "matched");
  const admin = makeRouter("/", ["admin"]).router;
  assert.equal(admin.match("/pt/conexao/bancos").status, "matched");
});

test("notFound: front programa o destino (home)", async () => {
  const { router } = makeRouter();
  assert.equal(router.match("/pt/nao-existe").status, "notFound");
  const m = await router.navigateToUrl("/pt/nao-existe");
  assert.equal(m.name, "home");
});

test("histórico: voltar/avançar respeitados", async () => {
  const { router } = makeRouter("/");
  await router.navigate("resumo");
  await router.navigate("simulador", { query: { prazo: 24 } });
  assert.equal(router.current.name, "simulador");
  router.back();
  assert.equal(router.current.name, "resumo");
  router.back();
  assert.equal(router.current.name, "home");
  router.forward();
  assert.equal(router.current.name, "resumo");
});

test("deep link e refresh: match direto da URL inicial", () => {
  const { router } = makeRouter("/en/simulator?prazo=48");
  assert.equal(router.current.name, "simulador");
  assert.equal(router.current.locale, "en");
  assert.equal(router.current.query.prazo, 48);
});

test("guard pode redirecionar", async () => {
  const def = defineRoutes({
    locales: ["pt"] as const,
    defaultLocale: "pt",
    home: "home",
    routes: {
      home: { path: { pt: "" } },
      privado: { path: { pt: "privado" }, guard: () => "/pt" },
    },
  });
  const router = createRouter(def, { history: new MemoryHistory("/"), viewTransitions: false, scrollRestoration: false });
  const m = await router.navigate("privado");
  assert.equal(m.name, "home");
});

test("prefetch chama o loader uma vez", async () => {
  let calls = 0;
  const def = defineRoutes({
    locales: ["pt"] as const,
    defaultLocale: "pt",
    routes: {
      home: { path: { pt: "" } },
      pesada: { path: { pt: "pesada" }, load: async () => { calls++; return {}; } },
    },
  });
  const router = createRouter(def, { history: new MemoryHistory("/"), viewTransitions: false, scrollRestoration: false });
  await router.prefetch("pesada");
  await router.prefetch("pesada");
  assert.equal(calls, 1);
});
