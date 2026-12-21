# @yukas/junee — ジュネー

<p align="center"><img src="assets/logo.svg" alt="Junee — carimbo Bengara com caminho, telhados, lua e nuvem" width="160"></p>

Roteador YuKAS. *Junee* (ジュネー) é a parte distintivamente okinawana de
道ジュネー (*michi-junē*): no Obon, os jovens percorrem as ruas do povoado
dançando Eisā e parando de casa em casa. Um roteador faz o mesmo com rotas:
percorre os caminhos visitando cada destino.

Zero dependências de runtime. Núcleo framework-agnostic + adaptador
Lit/Web Components. Rotas traduzidas por locale, estado na URL,
permissões com herança e exceção, tipagem forte.

## Instalação

```sh
npm install @yukas/junee
```

## Uso

```ts
import { createRouter, defineRoutes, q } from "@yukas/junee";

const definition = defineRoutes({
  locales: ["pt", "en"] as const,
  defaultLocale: "pt",
  home: "home",
  routes: {
    home: { path: { pt: "", en: "" } },               // "/" é a home
    resumo: { path: { pt: "resumo", en: "summary" } }, // /pt/resumo · /en/summary
    simulador: {
      path: { pt: "simulador", en: "simulator" },
      query: {                                          // estado na URL, tipado
        parcelas: q.int(12),
        taxaCartao: q.number(2.99),
        incluirFatura: q.boolean(false),
      },
    },
    vencimentos: {
      path: { pt: "vencimentos", en: "due-dates" },
      children: { mes: { path: { pt: ":ano/:mes", en: ":ano/:mes" } } },
    },
    conexao: {
      path: { pt: "conexao", en: "connection" },
      permissions: ["admin"],                           // replica p/ sub-rotas
      children: {
        status: { path: { pt: "status", en: "status" }, permissions: [] }, // exceção
        bancos: { path: { pt: "bancos", en: "banks" } },                   // herda admin
      },
    },
  },
});

const router = createRouter(definition, {
  getPermissions: () => permissoesDoZitadel(), // Set<string> | string[]
  notFound: "home",        // o front programa o destino do 404
  onForbidden: "home",     // idem para falta de permissão
});

router.subscribe((match) => render(match));
await router.navigate("simulador", { query: { taxaCartao: 9.42 } });
router.href("vencimentos.mes", { params: { ano: 2026, mes: 12 } }); // link compartilhável
await router.setQuery({ parcelas: 24 }); // estado na URL, sem recarregar
router.back(); router.forward();         // comportamento do navegador respeitado
```

### Lit / Web Components

```ts
import { RouterController, defineJuneeElements } from "@yukas/junee/lit";

defineJuneeElements(router); // <junee-link to="resumo">…</junee-link> <junee-outlet>

class App extends LitElement {
  private route = new RouterController(this, router);
  render() {
    return html`<p>${this.route.match.name} · ${this.route.locale}</p>`;
  }
}
```

## Decisões de desenho

- **Idioma e estado sempre na URL** (`/en/summary?prazo=24`): link
  compartilhável abre exatamente na mesma tela, refresh e deep link funcionam.
- **Permissão herda por padrão** e replica para sub-rotas; definir
  `permissions` numa sub-rota é a exceção programática (substitui o herdado;
  `[]` = público; `permissionMode: "extend"` soma).
- **404 é notFound, destino é do front**: nome de rota, URL ou handler —
  inclusive voltar para a Home. Sem handler, o match `notFound` é entregue
  para o front renderizar a própria tela.
- **Navegador respeitado**: voltar/avançar, scroll restoration, view
  transitions quando disponíveis, interceptação de `<a href>` internos.
- **Prefetch/lazy**: `load` por rota + `router.prefetch(nome)` (hover nos
  links via `data-junee-prefetch` / `<junee-link>`).
- **Tipagem**: nomes de rota (incl. filhos achatados `pai.filho`), params
  extraídos do template e query tipada por schema de codecs (`q.*`).
  Defaults são omitidos da URL.

## Licença

MIT © YuKAS

---

# @yukas/junee — ジュネー (English)

<p align="center"><img src="assets/logo.svg" alt="Junee — Bengara stamp with path, rooftops, moon and cloud" width="160"></p>

YuKAS router. *Junee* (ジュネー) is the distinctively Okinawan part of
道ジュネー (*michi-junē*): during Obon, young people walk the village
streets dancing Eisā, stopping house by house. A router does the same
with routes: it walks the paths, visiting each destination.

Zero runtime dependencies. Framework-agnostic core + Lit/Web Components
adapter. Translated routes per locale (`/pt/resumo`, `/en/summary`), state
in the URL, permissions with inheritance and per-route exceptions, strong
typing, browser back/forward respected, scroll restoration, view
transitions, prefetch/lazy routes, and a front-programmable notFound.

```sh
npm install @yukas/junee
```

See the Portuguese section above for the full example — the API is the same.
MIT © YuKAS
