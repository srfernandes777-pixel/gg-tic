; =====================================================================
; Instalador do GG-TIC (Inno Setup 6 — gratuito: https://jrsoftware.org/isinfo.php)
;
; Jeito fácil: rode  construir_tudo.bat  na pasta do projeto (faz o .exe, este
; instalador, o .zip portátil e o SHA-256), ou publique uma tag no GitHub.
;
; Jeito manual:
; 1. Gere o programa:   python construir_exe.py --com-ffmpeg
; 2. Abra ESTE arquivo no Inno Setup e clique em "Compile" (ou aperte Ctrl+F9).
; 3. O instalador aparece em  instalador\Saida\GG-TIC-Instalador.exe
;
; Ele instala na pasta do usuário (não pede senha de administrador), mostra a
; licença (GPL-3.0) e o resumo de privacidade, cria atalhos no Menu Iniciar e
; (se marcado) na Área de Trabalho, e aparece em "Adicionar ou remover programas".
; =====================================================================

#define Nome "GG-TIC"
#ifndef Versao
  #define Versao "2.5.1"   ; igual a VERSAO em legendas/config.py (o build automático passa /DVersao=...)
#endif
#define Autor "GGPD - Daniel Alves Fernandes"
#define Site "https://ggpd.com.br/gg-tic"
#define Exe "GG-TIC.exe"

[Setup]
AppId={{6E6B9C2E-2F4B-4B8E-9D5C-6C7A1E0F4A21}
AppName={#Nome}
AppVersion={#Versao}
AppVerName={#Nome} {#Versao}
AppPublisher={#Autor}
AppPublisherURL={#Site}
AppSupportURL={#Site}
AppUpdatesURL={#Site}
AppCopyright=Copyright (C) 2026 Daniel Alves Fernandes - GPL-3.0
VersionInfoVersion={#Versao}
VersionInfoProductName={#Nome}
VersionInfoProductVersion={#Versao}
VersionInfoCompany={#Autor}
VersionInfoDescription=Instalador do {#Nome}
DefaultDirName={localappdata}\Programs\{#Nome}
DefaultGroupName={#Nome}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
LicenseFile=..\LICENSE
InfoBeforeFile=ANTES-DE-INSTALAR.txt
OutputDir=Saida
; nome fixo: o link "última versão" do site e do GitHub sempre aponta para o mesmo arquivo
OutputBaseFilename=GG-TIC-Instalador
SetupIconFile=..\recursos\gg-tic.ico
UninstallDisplayIcon={app}\{#Exe}
UninstallDisplayName={#Nome}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
CloseApplications=yes

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "atalho"; Description: "Criar atalho na Área de Trabalho"; GroupDescription: "Atalhos:"

[Files]
; a pasta inteira gerada pelo construir_exe.py (já leva LICENSE.txt, PRIVACIDADE.md e TERCEIROS.md)
Source: "..\dist\GG-TIC\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\{#Nome}"; Filename: "{app}\{#Exe}"; AppUserModelID: "GGTIC.GeradorDeLegendas"
Name: "{group}\Verificar instalação do {#Nome}"; Filename: "{app}\{#Exe}"; Parameters: "--verificar"
Name: "{group}\Licença e privacidade do {#Nome}"; Filename: "{app}\PRIVACIDADE.md"
Name: "{group}\Desinstalar {#Nome}"; Filename: "{uninstallexe}"
Name: "{userdesktop}\{#Nome}"; Filename: "{app}\{#Exe}"; Tasks: atalho; AppUserModelID: "GGTIC.GeradorDeLegendas"

[Run]
Filename: "{app}\{#Exe}"; Description: "Abrir o {#Nome} agora"; Flags: nowait postinstall skipifsilent
; "Atualizar agora" (dentro do programa) roda o instalador em silêncio com /RELANCAR=1: abre de novo no fim
Filename: "{app}\{#Exe}"; Flags: nowait; Check: Relancar

[Code]
function Relancar: Boolean;
begin
  Result := ExpandConstant('{param:RELANCAR|0}') = '1';
end;

// Depois de instalar: se o FFmpeg não veio junto e também não existe no PC, explica como instalar.
procedure CurStepChanged(CurStep: TSetupStep);
var
  Codigo: Integer;
begin
  if CurStep <> ssPostInstall then Exit;
  if FileExists(ExpandConstant('{app}\ffmpeg\ffmpeg.exe')) then Exit;
  if Exec('cmd.exe', '/c where ffmpeg', '', SW_HIDE, ewWaitUntilTerminated, Codigo) and (Codigo = 0) then Exit;
  if not WizardSilent then
    MsgBox('Atenção: o FFmpeg não foi encontrado neste computador.' + #13#10 +
           'O GG-TIC precisa dele. Abra o terminal e rode:' + #13#10 + #13#10 +
           '    winget install Gyan.FFmpeg', mbInformation, MB_OK);
end;
