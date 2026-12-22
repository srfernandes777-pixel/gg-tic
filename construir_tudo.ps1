<#
  GG-TIC: gera TUDO o que vai para o site, num comando só.

  No seu PC (Windows):   dê dois cliques em  construir_tudo.bat
  No GitHub:             o .github/workflows/publicar.yml usa este mesmo script, por etapas.

  Resultado em  instalador\Saida\ :
     GG-TIC-Instalador.exe   o instalador (o que a maioria vai baixar)
     GG-TIC-Portatil.zip     a versão portátil (sem instalar)
     SHA256SUMS.txt          a "impressão digital" de cada arquivo, para conferir o download
     versao.json             vai para o site, em  downloads/gg-tic/versao.json  (avisa da versão nova)

  Precisa de: Python com as bibliotecas do requirements.txt, e o Inno Setup 6
  (https://jrsoftware.org/isdl.php). O FFmpeg vem da pasta  ffmpeg\  do projeto,
  de -FfmpegPasta, ou do que estiver instalado no PC.

  Etapas (o GitHub roda separado para assinar no meio):
     programa    gera e confere  dist\GG-TIC\
     instalador  gera o instalador a partir de  dist\GG-TIC\
     final       .zip portátil, SHA-256 e versao.json
     tudo        as três (padrão)
#>
param(
    [ValidateSet("tudo", "programa", "instalador", "final")] [string]$Etapa = "tudo",
    [string]$FfmpegPasta = "",
    [string]$Python = "",
    [string]$Notas = ""
)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$versao = (Select-String -Path "legendas\config.py" -Pattern '^VERSAO\s*=\s*"([^"]+)"').Matches[0].Groups[1].Value
$repo = "srfernandes777-pixel/gg-tic"
$saida = Join-Path $PSScriptRoot "instalador\Saida"
Write-Host "`n=== GG-TIC $versao · etapa: $Etapa ===`n" -ForegroundColor Yellow

function Passo($texto) { Write-Host "`n>> $texto" -ForegroundColor Cyan }

# ------------------------------------------------------------------ 1. o programa
if ($Etapa -in "tudo", "programa") {
    if (-not $Python) {
        if (Test-Path ".venv\Scripts\python.exe") { $Python = (Resolve-Path ".venv\Scripts\python.exe").Path }
        elseif (Test-Path "venv\Scripts\python.exe") { $Python = (Resolve-Path "venv\Scripts\python.exe").Path }
        else { $Python = "python" }
    }
    Passo "Conferindo o PyInstaller ($Python)"
    $tem = & $Python -c "import importlib.util; print(importlib.util.find_spec('PyInstaller') is not None)"
    if ($tem -ne "True") { & $Python -m pip install pyinstaller; if ($LASTEXITCODE) { throw "Não consegui instalar o PyInstaller." } }

    if (-not $FfmpegPasta) {
        foreach ($c in "ffmpeg\bin", "ffmpeg") { if (Test-Path "$c\ffmpeg.exe") { $FfmpegPasta = (Resolve-Path $c).Path; break } }
    }
    $argumentos = @("construir_exe.py")
    if ($FfmpegPasta) { $argumentos += @("--ffmpeg-pasta", $FfmpegPasta); Write-Host "FFmpeg de: $FfmpegPasta" }
    else { $argumentos += "--com-ffmpeg"; Write-Host "FFmpeg: o que estiver instalado no PC" }

    Passo "Gerando o GG-TIC.exe (alguns minutos)"
    & $Python @argumentos
    if ($LASTEXITCODE) { throw "O construir_exe.py falhou." }
    if (-not (Test-Path "dist\GG-TIC\ffmpeg\ffmpeg.exe")) { Write-Warning "O FFmpeg NÃO foi junto. O instalador vai avisar o usuário para instalar." }

    Passo "Conferindo o programa gerado (GG-TIC.exe --verificar)"
    $env:GG_TIC_CI = "1"
    $p = Start-Process -FilePath "dist\GG-TIC\GG-TIC.exe" -ArgumentList "--verificar" -Wait -PassThru
    $relatorio = Join-Path $env:LOCALAPPDATA "GG-TIC\verificacao.txt"
    if (Test-Path $relatorio) { Get-Content $relatorio | Write-Host }
    if ($p.ExitCode -ne 0) { throw "A verificação encontrou itens faltando (veja acima)." }
}

# ------------------------------------------------------------------ 2. o instalador
if ($Etapa -in "tudo", "instalador") {
    Passo "Gerando o instalador (Inno Setup)"
    $iscc = @("${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe", "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
              "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $iscc) { throw "Inno Setup 6 não encontrado. Baixe em https://jrsoftware.org/isdl.php e rode de novo." }
    & $iscc "/DVersao=$versao" "instalador\GG-TIC.iss"
    if ($LASTEXITCODE) { throw "O Inno Setup falhou." }
}

# ------------------------------------------------------------------ 3. zip, SHA-256 e versao.json
if ($Etapa -in "tudo", "final") {
    New-Item -ItemType Directory -Force -Path $saida | Out-Null
    Passo "Versão portátil (.zip)"
    $zip = Join-Path $saida "GG-TIC-Portatil.zip"
    if (Test-Path $zip) { Remove-Item $zip }
    tar.exe -a -c -f $zip -C dist GG-TIC
    if ($LASTEXITCODE) { throw "Não consegui criar o .zip." }

    Passo "SHA-256"
    $deb = "gg-tic_amd64.deb"                          # gerado no Linux (linux/construir_deb.sh)
    $linhas = foreach ($nome in "GG-TIC-Instalador.exe", "GG-TIC-Portatil.zip", $deb) {
        $arq = Join-Path $saida $nome
        if (Test-Path $arq) { "{0}  {1}" -f (Get-FileHash $arq -Algorithm SHA256).Hash.ToLower(), $nome }
    }
    $linhas | Set-Content -Encoding ascii (Join-Path $saida "SHA256SUMS.txt")
    $linhas | Write-Host

    Passo "versao.json (para o site)"
    if (-not $Notas) {
        # sem notas digitadas (lançamento pela tag): usa o título da versão no LEIA-ME_MUDANCAS.md
        $padrao = "^# Vers[ãa]o $([regex]::Escape($versao))\s*[—-]\s*(.+)$"
        $titulo = Get-Content "LEIA-ME_MUDANCAS.md" -Encoding UTF8 -TotalCount 5 | Where-Object { $_ -match $padrao } | Select-Object -First 1
        if ($titulo -and ($titulo -match $padrao)) { $Notas = $Matches[1].Trim() + "." }
    }
    if (-not $Notas) { $Notas = "Melhorias e correções. Veja as novidades no site." }
    $sha = ($linhas | Where-Object { $_ -like "*GG-TIC-Instalador.exe" }) -replace "\s.*$", ""
    $shaDeb = ($linhas | Where-Object { $_ -like "*$deb" }) -replace "\s.*$", ""
    $json = [ordered]@{
        versao = $versao
        data   = (Get-Date -Format "yyyy-MM-dd")
        notas  = $Notas
        url    = "https://github.com/$repo/releases/download/v$versao/GG-TIC-Instalador.exe"
        url_linux = "https://github.com/$repo/releases/download/v$versao/$deb"
        sha256 = $sha
        sha256_linux = $shaDeb
        minima = "0"
    } | ConvertTo-Json
    # UTF-8 sem BOM (o programa lê assim)
    [IO.File]::WriteAllText((Join-Path $saida "versao.json"), $json, (New-Object Text.UTF8Encoding $false))
    Get-Content (Join-Path $saida "versao.json") | Write-Host
}

Write-Host "`nPronto! Arquivos em: $saida`n" -ForegroundColor Green
