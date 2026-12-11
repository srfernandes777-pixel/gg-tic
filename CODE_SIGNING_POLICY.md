# Code signing policy · Política de assinatura de código

**Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by
[SignPath Foundation](https://signpath.org).**

*Assinatura de código gratuita fornecida pela SignPath.io, com certificado emitido pela
SignPath Foundation.*

> **Situação:** pedido de adesão ao programa da SignPath Foundation em andamento. Até a aprovação,
> as versões saem sem assinatura; confira-as pelo SHA-256 publicado em cada Release.
> *Status: application to the SignPath Foundation program in progress.*

## O que é assinado · What is signed

Somente os arquivos do próprio GG-TIC, gerados pelo GitHub Actions
(`.github/workflows/publicar.yml`) a partir do código deste repositório público:

- `GG-TIC.exe` (o programa)
- `GG-TIC-Instalador.exe` (o instalador, gerado pelo Inno Setup)

Bibliotecas de terceiros que vão junto (Python, FFmpeg, ONNX Runtime e outras, listadas em
[TERCEIROS.md](TERCEIROS.md)) **não** são assinadas com este certificado.

*Only GG-TIC's own binaries, built by GitHub Actions from this public repository, are signed.
Bundled third-party binaries are not signed with this certificate.*

## Equipe · Team roles

| Papel · Role | Quem · Who |
|---|---|
| Autor (commit sem revisão) · Committer | [Daniel Alves Fernandes (@srfernandes777-pixel)](https://github.com/srfernandes777-pixel) |
| Revisor (pull requests de terceiros) · Reviewer | [Daniel Alves Fernandes (@srfernandes777-pixel)](https://github.com/srfernandes777-pixel) |
| Aprovador (cada assinatura) · Approver | [Daniel Alves Fernandes (@srfernandes777-pixel)](https://github.com/srfernandes777-pixel) |

- Todos os membros usam autenticação em dois fatores (MFA) no GitHub e no SignPath.
- Contribuições de outras pessoas entram só por pull request revisado.
- Cada versão assinada é aprovada manualmente no SignPath.

## Privacidade · Privacy

Este programa não envia nenhuma informação para outros sistemas sem que o usuário peça, exceto a
busca de versão nova (que pode ser desligada) e o download dos modelos de IA quando o recurso é
usado. Detalhes na [Política de Privacidade](PRIVACIDADE.md), que também aparece durante a
instalação.

*This program will not transfer any information to other networked systems unless specifically
requested by the user or the person installing or operating it, except for an update check that
can be turned off. See the [privacy policy](PRIVACIDADE.md), which is also shown during setup.*

Componentes de terceiros que afetam o usuário: os modelos de IA são baixados do
[Hugging Face](https://huggingface.co/privacy) e do
[GitHub](https://docs.github.com/pt/site-policy/privacy-policies/github-general-privacy-statement).

## Como conferir · How to verify

```powershell
Get-AuthenticodeSignature .\GG-TIC-Instalador.exe | Format-List Status, SignerCertificate
Get-FileHash .\GG-TIC-Instalador.exe     # compare com SHA256SUMS.txt da Release
```
