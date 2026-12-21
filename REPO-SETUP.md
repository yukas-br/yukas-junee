# Setup do repo e primeira publicação — @yukas/junee

Estado: lib pronta e testada localmente em `~/workspace/yukas-junee`
(build limpo, 9/9 testes, `npm pack --dry-run` ok, 9,1 kB).
Nome confirmado livre no npm em 2026-12-21 (`npm view @yukas/junee` → 404).

## Ordem exata

### 1. Criar o repo (navegador logado do Akira)
GitHub App do Muse não cria repo na org `yukas-br` (403 conhecido).

- github.com/organizations/yukas-br/repositories/new
- Nome: `yukas-junee` · **Public** (lib open source, como o DS) · sem README inicial
- Descrição: `Junee (ジュネー) — roteador YuKAS: rotas traduzidas, estado na URL, permissões, zero dependências`

### 2. Subir o código
Pelo conector do Muse (texto UTF-8) ou pelo terminal do Akira:

```sh
cd ~/workspace/yukas-junee   # ou onde o código estiver
git init -b main && git add -A
git commit -m "feat(junee): roteador YuKAS v0.1.0"
git remote add origin https://github.com/yukas-br/yukas-junee.git
git push -u origin main
```

### 3. Workflows (navegador logado)
GitHub App não escreve `.github/workflows/`. Criar os dois arquivos com o
conteúdo já pronto em `.github/workflows/` desta pasta:
`ci.yml` (build+testes) e `release.yml` (publica no npm por tag SemVer).

### 4. Primeira publicação no npm (credencial do Akira)
Trusted Publishing só funciona depois que o pacote existe — mesma sequência
do `@yukas/design-system`:

1. npmjs.com → Access Tokens → gerar **token bypass de curta duração**
   (granular, só publish, expira em dias).
2. GitHub repo → Settings → Secrets and variables → Actions →
   `NPM_TOKEN` = token gerado.
3. Tag e push: `git tag v0.1.0 && git push origin v0.1.0`
   → workflow `release` builda, testa e publica `@yukas/junee@0.1.0`
   com provenance.
4. **Mesmo dia**: npmjs.com → pacote `@yukas/junee` → Settings →
   Trusted Publisher → GitHub Actions (owner `yukas-br`, repo
   `yukas-junee`, workflow `release.yml`); validar com um patch
   (`v0.1.1` com um `fix:` real) publicado via OIDC; **revogar o token
   bypass** e remover o secret `NPM_TOKEN`.

### 5. Integração no Kakeibo (v0.2.0 do app)
Trocar as abas por rotas Junee (`/pt/resumo`, `/en/summary`, estado do
simulador na query, permissões admin/esposa com Zitadel), consumindo
`@yukas/junee` do npm — sem cópia local.
