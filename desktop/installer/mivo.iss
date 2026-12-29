; Windows installer for Mivo. Build it with `bun run desktop:installer`.
;
; Installs per user, so neither the installer nor the in-app updater needs administrator rights.
; The library in %LOCALAPPDATA%\mivo is separate and is never touched, not even by uninstalling.

#ifndef AppVersion
  #error Pass /DAppVersion=x.y.z
#endif

[Setup]
; Identifies the app across versions. Never change it, or updates install a second copy.
AppId={{BCFBEC95-B40A-42FF-ADE2-2D1C439904BD}
AppName=Mivo
AppVersion={#AppVersion}
AppPublisher=Metwas
DefaultDirName={localappdata}\Programs\Mivo
DisableProgramGroupPage=yes
DisableDirPage=auto
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=..\resources\win\mivo.ico
UninstallDisplayIcon={app}\mivo-desktop.exe
OutputDir=..\..\release
OutputBaseFilename=Mivo-Setup-x86_64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[InstallDelete]
; The web assets have a hash in their name, so old ones would pile up with every update.
Type: filesandordirs; Name: "{app}\dist"
Type: filesandordirs; Name: "{app}\locales"

[Files]
Source: "..\..\release\desktop\*"; DestDir: "{app}"; Excludes: "*.lib,*.pdb,CMakeLists.txt,archive.json"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Mivo"; Filename: "{app}\mivo-desktop.exe"
Name: "{autodesktop}\Mivo"; Filename: "{app}\mivo-desktop.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\mivo-desktop.exe"; Description: "{cm:LaunchProgram,Mivo}"; Flags: nowait postinstall skipifsilent
; The in-app updater runs this installer silently and asks for a relaunch (desktop/src/update.rs).
Filename: "{app}\mivo-desktop.exe"; Flags: nowait; Check: RelaunchRequested

[Code]
function RelaunchRequested: Boolean;
begin
  Result := ExpandConstant('{param:RELAUNCH|0}') = '1';
end;
