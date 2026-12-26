# Como publicar o GG-TIC

Guia passo a passo, do código no seu PC até o botão "Baixar" no site e o `.exe` assinado.
Faça uma vez as partes 1 a 4. Depois, cada versão nova é só a parte 5.

---

## 1. Colocar o código no GitHub (uma vez)

1. Ative a **verificação em duas etapas** na sua conta do GitHub (Settings > Password and
   authentication). A SignPath exige.
2. Crie um repositório **público** chamado `gg-tic` em <https://github.com/new>, sem README e sem
   licença (o projeto já tem os dois).
3. No terminal, dentro da pasta do projeto:

   ```bash
   git init
   git add .
   git commit -m "GG-TIC 2.0.0"
   git branch -M main
   git remote add origin https://github.com/srfernandes777-pixel/gg-tic.git
   git push -u origin main
   ```

   A pasta `ffmpeg\` não sobe (está no `.gitignore`): o GitHub baixa o FFmpeg sozinho na hora de montar.

## 2. Lançar a primeira versão (sem assinatura)

A SignPath só aceita projetos que **já têm uma versão publicada**. Então a 2.0.0 sai sem assinar:

```bash
git tag v2.0.0
git push origin v2.0.0
```

- Abra a aba **Actions** do repositório e acompanhe "Publicar GG-TIC" (uns 20 minutos).
- No fim, a aba **Releases** mostra `GG-TIC-Instalador.exe`, `GG-TIC-Portatil.zip`,
  `SHA256SUMS.txt` e `versao.json`.
- Baixe o instalador e teste num Windows (de preferência um sem Python).

> Se algo falhar, clique no passo vermelho em Actions, copie a mensagem e me mande.
> Para testar sem lançar: Actions > "Publicar GG-TIC" > **Run workflow** (os arquivos ficam
> para baixar no próprio resumo da execução).

**Sem GitHub?** Dá para gerar tudo no seu PC: instale o [Inno Setup 6](https://jrsoftware.org/isdl.php)
e dê dois cliques em `construir_tudo.bat`. Os arquivos saem em `instalador\Saida\`. Para o site,
porém, os links apontam para as Releases do GitHub: suba os arquivos numa Release com o nome
`v2.0.0`, criada à mão.

## 3. Publicar no site

1. Copie os arquivos do pacote do site (`SITEGGPD-atualizado.zip`) por cima do repositório do site.
2. Troque `downloads/gg-tic/versao.json` pelo `versao.json` da Release (ele já traz a data e o SHA-256).
3. Faça commit e push. O Cloudflare Pages publica sozinho em 1 ou 2 minutos.
4. Confira: <https://ggpd.com.br/gg-tic>, <https://ggpd.com.br/ferramentas> e
   <https://ggpd.com.br/downloads/gg-tic/versao.json>.

A página do GG-TIC lê a versão, o tamanho e o SHA-256 direto do GitHub. Se o GitHub estiver fora
do ar, ficam os valores escritos na página.

## 4. Pedir a assinatura grátis (SignPath Foundation)

1. Preencha o formulário em <https://signpath.org/apply> com:
   - Projeto: **GG-TIC**. Repositório: `https://github.com/srfernandes777-pixel/gg-tic`
   - Página de download: `https://ggpd.com.br/gg-tic`
   - Licença: **GPL-3.0**. Build: **GitHub Actions** (`.github/workflows/publicar.yml`)
   - Política: `CODE_SIGNING_POLICY.md` (o README e a página de download já têm o link
     "Code signing policy", como a SignPath pede)
2. Espere a aprovação (pode levar algumas semanas). Eles respondem por e-mail.
3. Já aprovado, no painel do SignPath (<https://app.signpath.io>):
   - Ligue o **GitHub** como *Trusted Build System* do projeto.
   - Crie o projeto com o slug **`gg-tic`** (se já não vier criado).
   - Crie duas **Artifact configurations** com os slugs **`programa`** e **`instalador`**, colando o
     conteúdo dos arquivos `.signpath/artifact-configuration-programa.xml` e
     `.signpath/artifact-configuration-instalador.xml`.
   - Crie a **Signing policy** `release-signing`, com você como aprovador (cada versão espera o
     seu "Approve").
   - Crie um **usuário de CI** (CI user) e gere um **API token** para ele, com permissão de enviar
     pedidos nesse projeto.
4. No GitHub, em `gg-tic` > Settings > Secrets and variables > Actions:
   - aba **Secrets** > New: `SIGNPATH_API_TOKEN` = o token do passo anterior;
   - aba **Variables** > New: `SIGNPATH_ORGANIZATION_ID` = o ID da sua organização no SignPath.
5. Mude a linha "Situação" em `CODE_SIGNING_POLICY.md` para dizer que a assinatura está ativa.

Pronto: a partir da próxima versão, o build para no meio, espera você aprovar no SignPath (chega um
e-mail) e continua com o programa e o instalador assinados.

> **Sobre o aviso azul do Windows (SmartScreen):** a assinatura tira o "editor desconhecido", mas
> o SmartScreen também olha a *reputação*, que cresce com o número de downloads. Nas primeiras
> semanas o aviso ainda pode aparecer; a página do site explica como passar por ele.

## 5. Cada versão nova

1. Troque o número em todos os lugares de uma vez (config.py, instalador, `?v=` da interface e modo
   de ensaio). Sem isso, o WebView pode mostrar a tela velha guardada no cache:

   ```bash
   python ferramentas/versao.py 2.0.1
   ```

2. Rode os testes automáticos (exportação, legendas, legenda queimada, salvar/abrir projeto). Tem que
   terminar com **TUDO CERTO**. O GitHub roda os mesmos testes antes de gerar o instalador e para tudo
   se algum falhar:

   ```bash
   python -m testes
   ```

3. Commit e tag com o mesmo número:

   ```bash
   git commit -am "GG-TIC 2.0.1"
   git push
   git tag v2.0.1
   git push origin v2.0.1
   ```

4. Aprove o pedido de assinatura no SignPath, quando o e-mail chegar.
5. Quando a Release aparecer, copie o `versao.json` dela para `downloads/gg-tic/versao.json` no site
   e publique. A partir daí, quem abrir o GG-TIC antigo recebe o aviso de versão nova.

Para escrever as **notas da versão** (o texto do aviso), edite o campo `"notas"` do `versao.json`
antes de pôr no site.

## 6. Linux (.deb)

Não precisa fazer nada a mais: a cada tag, o GitHub também

1. monta o `gg-tic_amd64.deb` num Ubuntu 22.04;
2. **testa de verdade**: instala com o `apt` num Ubuntu 22.04 e num 24.04 (as bases do Mint 21 e
   22), roda `gg-tic --verificar`, abre a janela numa tela virtual e desinstala;
3. só se tudo passar, segue para o Windows e põe o `.deb` na mesma Release, no `SHA256SUMS.txt`
   e no `versao.json` (campo `url_linux`, que o GG-TIC do Linux usa no aviso de versão nova).

Para gerar no seu PC (num Linux): `bash linux/construir_deb.sh`.

Como o `.deb` funciona: ele leva o código do programa; o `apt` instala o que é do sistema (Python,
janela GTK/WebKitGTK, FFmpeg, GStreamer) e, na instalação, as bibliotecas de IA vão para
`/usr/lib/gg-tic/venv` (baixadas do PyPI, cerca de 200 MB). Se a instalação estiver sem internet,
o programa baixa na primeira vez que abrir, com uma janelinha de progresso.

> A assinatura da SignPath vale para o Windows. No Linux, o `.deb` é conferido pelo SHA-256.

## Onde fica cada coisa

| Arquivo | Para quê |
|---|---|
| `LICENSE` | texto da GPL-3.0 (aparece no instalador) |
| `PRIVACIDADE.md` | política de privacidade do programa (LGPD) |
| `TERCEIROS.md` | licenças dos componentes de terceiros e o código-fonte do FFmpeg |
| `CODE_SIGNING_POLICY.md` | política de assinatura exigida pela SignPath |
| `instalador/ANTES-DE-INSTALAR.txt` | resumo de licença e privacidade, que aparece no instalador |
| `construir_tudo.ps1` / `.bat` | gera tudo no seu PC (e o GitHub usa o mesmo script) |
| `.github/workflows/publicar.yml` | o build automático no GitHub |
| `.signpath/*.xml` | configurações de artefato para colar no SignPath |
| `linux/construir_deb.sh` | gera o `.deb` (Ubuntu, Mint, Debian) |
| `linux/gg-tic`, `linux/preparar.sh` | o comando do menu e a preparação das bibliotecas |
| `linux/gg-tic.desktop`, `linux/icones/` | o atalho no menu de aplicativos e o ícone |

## Mandar o código para alguém (ou guardar uma cópia)

Não zipe a pasta inteira: o ambiente do Python (`.venv`) sozinho passa de 100 MB. Use:

```bash
python ferramentas/empacotar_codigo.py
```

Sai um `GG-TIC-<versão>-codigo.zip` de poucos MB na pasta de cima, só com o código.
