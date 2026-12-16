# Política de Privacidade do GG-TIC

*Última atualização: 11 de dezembro de 2026 · versão 2.0*

O GG-TIC é um programa gratuito e de código aberto, feito por **Daniel Alves Fernandes (GGPD)**.
Esta política explica, em linguagem simples, o que o programa faz com os seus dados, conforme a
Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).

## Resumo

- **Os seus vídeos, áudios e legendas nunca saem do seu computador.** A transcrição (Whisper),
  a edição, a tradução e os recursos de inteligência artificial rodam na sua máquina.
- **O GG-TIC não tem conta, cadastro, anúncios nem estatísticas de uso.** Não coletamos nome,
  e-mail, localização ou qualquer dado pessoal.
- O programa só usa a internet em **três situações**, descritas abaixo. Todas podem ser evitadas.

## Quando o programa usa a internet

### 1. Procurar versão nova (pode ser desligada)

Ao abrir, no máximo uma vez a cada poucas horas, o GG-TIC lê um arquivo pequeno com o número da
versão mais recente em `https://ggpd.com.br/downloads/gg-tic/versao.json`.

- O que é enviado: só o pedido do arquivo, com a versão do programa (por exemplo, `GG-TIC/2.0.0`).
  Nenhum dado seu, nenhum nome de arquivo, nenhum identificador.
- Como em qualquer acesso a um site, o servidor (Cloudflare, que hospeda o site da GGPD) recebe o
  endereço IP da sua conexão. A GGPD não usa esse dado para identificar ninguém.
- **Para desligar:** no menu inicial, clique em **Sobre** e desmarque
  *"Procurar versão nova ao abrir"*. O botão da versão continua funcionando quando você quiser.

### 2. Baixar os modelos de inteligência artificial (só quando você pede)

Os modelos não vêm no instalador porque são grandes. Eles são baixados **uma vez**, quando você
escolhe usar o recurso, e depois funcionam sem internet:

| Recurso | De onde vem |
|---|---|
| Transcrição (Whisper: modelos *base*, *small*, *medium*…) | Hugging Face (`huggingface.co`, repositórios Systran) |
| Tradução (NLLB-200) | Hugging Face (`huggingface.co`) |
| Remover fundo (Robust Video Matting) | GitHub (`github.com`) |
| Borrar rostos (Ultra-Light Face Detector) | GitHub (`raw.githubusercontent.com`) |

Nesses downloads o seu computador se conecta aos servidores do Hugging Face ou do GitHub, que
recebem o seu endereço IP, como em qualquer download. As estatísticas de uso da biblioteca do
Hugging Face ficam **desligadas** no GG-TIC. Políticas desses serviços:
[Hugging Face](https://huggingface.co/privacy) · [GitHub](https://docs.github.com/pt/site-policy/privacy-policies/github-general-privacy-statement).

### No Linux: as bibliotecas, na instalação

No Linux, o instalador `.deb` baixa uma vez as bibliotecas do programa (Whisper, IA, janela) do
repositório oficial do Python, o [PyPI](https://pypi.org/) (`pypi.org` e `files.pythonhosted.org`),
e o próprio sistema baixa pelo `apt` o que faltar (FFmpeg e a janela). Nada seu é enviado: só os
pedidos dos arquivos. Política do PyPI: <https://policies.python.org/pypi.org/Privacy-Notice/>.

### 3. Links que você clica

Os botões **Apoiar**, **Site** e **Código-fonte** abrem o seu navegador. A partir daí vale a
política do site aberto (por exemplo, a do [Mercado Pago](https://www.mercadopago.com.br/privacidade)
para doações). O GG-TIC não recebe nenhum dado do pagamento.

## O que fica guardado no seu computador

Para lembrar das suas escolhas, o programa guarda na sua pasta de usuário
(no Windows, `%LOCALAPPDATA%\GG-TIC`; no Linux, `~/.local/state/gg-tic`):

- preferências (estilo, idioma, pasta de saída, atalhos), lista de arquivos recentes, vocabulário,
  rascunhos de recuperação, versões de projetos e um registro técnico (`gg-tic.log`) para ajudar a
  encontrar erros;
- os modelos de IA baixados (na pasta do GG-TIC e no cache do Hugging Face, `~/.cache/huggingface`).
- os projetos do ateliê de Vídeo salvos automaticamente (`.ggtic`), em `Documentos\GG-TIC\Projetos`
  ou na pasta que você escolher. Dá para desligar o salvamento automático no indicador ao lado de Salvar.

Nada disso é enviado a ninguém. O registro técnico só sai do seu computador se **você** decidir
mandá-lo, por exemplo ao relatar um problema por e-mail. Ao desinstalar, o programa é removido; as
pastas acima podem ser apagadas à mão se você quiser limpar tudo.

## Plugins

Plugins são extensões que você instala por conta própria. Plugins com código só rodam depois que
você permite. Um plugin de terceiros pode ter regras próprias: instale apenas os de quem você confia.

## Seus direitos (LGPD)

Como o GG-TIC não coleta dados pessoais, não há dados seus guardados pela GGPD para consultar,
corrigir ou apagar. Se tiver qualquer dúvida sobre privacidade, fale com o responsável:

**Daniel Alves Fernandes (GGPD)** · [contato@ggpd.com.br](mailto:contato@ggpd.com.br) ·
<https://ggpd.com.br/politica-privacidade>

## Mudanças nesta política

Se o programa passar a usar a internet de outro jeito, esta política será atualizada antes, e a
mudança aparecerá nas notas da versão.
