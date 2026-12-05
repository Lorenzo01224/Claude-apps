; Installazione per il solo utente corrente (non servono permessi di amministratore).
Unicode true
!include "MUI2.nsh"
Name "Finanze"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\Finanze"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "${ICON}"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Finanze"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Finanze.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Italian"

Section
  SetOutPath "$INSTDIR"
  File /r "${APPDIR}/*"
  WriteUninstaller "$INSTDIR\Disinstalla.exe"
  CreateShortcut "$SMPROGRAMS\Finanze.lnk" "$INSTDIR\Finanze.exe"
  CreateShortcut "$DESKTOP\Finanze.lnk" "$INSTDIR\Finanze.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "Finanze"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\Finanze.exe"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Disinstalla.exe"'
SectionEnd

; I dati inseriti stanno in %APPDATA%\Finanze e non vengono toccati.
Section "Uninstall"
  Delete "$SMPROGRAMS\Finanze.lnk"
  Delete "$DESKTOP\Finanze.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
