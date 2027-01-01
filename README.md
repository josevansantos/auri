# Auri EQ

Extensão do Chrome que grava curvas no cabo DSP do Kuba Auri e **reconhece qual está gravada**, inclusive as
gravadas pelo [site da Kuba](https://equalizador.kuba.audio/).

## Instalar

Precisa do Chrome ou Edge 116 ou mais novo, no computador.

1. Rode `npm install` e `npm run build`, ou baixe `auri-eq-extension-<versão>.zip` de uma release e descompacte.
2. Em `chrome://extensions`, ligue o **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e escolha a pasta `dist/` (ou a descompactada).
4. Clique no ícone do Auri EQ e em **Conectar**. O Chrome pede para escolher o cabo só na primeira vez.

Recarregue as abas do site da Kuba que já estavam abertas.

## Por que o site da Kuba erra o perfil

O site não lê o fone: ele mostra o último perfil salvo no `localStorage` daquele navegador. E grava todos os
perfis com a mesma tag (101), então o cabo também não tem como diferenciá-los.

O cabo não devolve o EQ gravado, só a tag de 1 byte da última gravação. A extensão usa uma tag por curva e a lê
ao conectar, depois de gravar e quando a aba volta ao foco. No site da Kuba, ela troca a tag 101 pela da curva
que está sendo gravada (`src/tagger.js`); a equalização não muda. Se o site gravar uma curva que a extensão não
conhece, nada é alterado.

| Tag | Significado |
|---|---|
| 101 | Gravada sem a extensão: impossível saber qual |
| 160–170 | Curvas oficiais |
| 176–254 | Curvas importadas (calculada a partir do conteúdo) |

A tag identifica, não prova: duas curvas próprias de computadores diferentes têm cerca de 1 chance em 79 de
usar o mesmo número.

O console da página da extensão (Cmd+Option+J) mostra cada report enviado (→), cada resposta (←) e a tag lida.

## Curvas próprias

Clique em **Baixar modelo**, edite e use **Importar JSON**. Importar de novo com o mesmo nome atualiza a curva.

| Campo | Valores |
|---|---|
| `nome` | até 40 caracteres, diferente das oficiais |
| `descricao` | opcional, até 120 caracteres |
| `alvo` | `"jm1"` ou `"harman"`: só muda a linha de comparação do gráfico |
| `preamp` | −24 a 0 dB |
| `filtros` | 1 a 10 |
| `tipo` | `"PK"` (pico), `"LS"` (low shelf), `"HS"` (high shelf) |
| `freq` | 20 a 20000 Hz |
| `ganho` | −12 a 12 dB |
| `q` | 0.1 a 10 |

O arquivo aceita várias curvas em `curvas`. A extensão avisa se a combinação de ganhos puder distorcer.

## Desenvolvimento

| Comando | O que faz |
|---|---|
| `npm run build` | Monta a extensão em `dist/` |
| `npm run lint` | Biome |
| `npm test` | Testes de unidade |
| `npm run test:e2e` | Carrega a extensão no Chromium, com um cabo simulado (antes, `npm run test:e2e:install`) |
| `npm run check` | Tudo acima |

### CI e releases

| Workflow | Quando | O que faz |
|---|---|---|
| `e2e.yml` | Pull request para `main` | Lint, testes de unidade e de navegador |
| `release.yml` | Merge em `main` | Testa, escolhe a versão, monta e publica o zip em uma release do GitHub |

A versão sai dos [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/) desde a última tag:
`feat` sobe a minor; `fix`, `perf` e `refactor`, a patch; `!` ou `BREAKING CHANGE:`, a major. Não altere a versão
nem crie tags à mão. O workflow faz push em `main`, então uma proteção de branch que exija PR o bloqueia.

O campo `key` do manifest fixa o ID da extensão (`pokmpcdnhfhdphpeijjbjmmjfcekbgee`) em qualquer pasta. Se ele
mudar, as curvas importadas e a permissão do cabo se perdem. A metade privada, `extension-key.pem`, fica fora do
Git: guarde-a em um gerenciador de senhas.

## Linux

O acesso ao cabo exige uma regra em `/etc/udev/rules.d/70-auri.rules`:

```
KERNEL=="hidraw*", ATTRS{idVendor}=="3302", ATTRS{idProduct}=="8902", TAG+="uaccess"
```

## Referências

Curvas e medição: [equalizador.kuba.audio](https://equalizador.kuba.audio/). Protocolo:
[eqcaps](https://github.com/potatosalad775/eqcaps) e [open-auri](https://github.com/marco-jardim/open-auri).
Projeto não oficial, sem vínculo com a Kuba.
