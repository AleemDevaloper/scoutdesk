; Scoutdesk Desktop 1.0 - Premium Windows x64 Installer (NSIS / MUI2)
;
; Wizard flow: Welcome -> Licence Agreement -> Components -> Install Location ->
;              Installing (progress) -> Finish (launch option)
; Uninstaller: Confirm -> Uninstalling -> Finish. Workspace data is never removed.
;
; Build with: desktop/build.ps1 (generates art\, stages the app payload in dist\ and
; compiles this script with makensis). Every path below is relative to the build
; staging directory, which contains: setup.nsi, license.txt, logo.ico, art\, dist\.

Unicode True
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

; ----------------------------- Product identity -----------------------------
!ifndef APP_VERSION
  !define APP_VERSION "1.0"
!endif
!ifndef APP_VERSION_4
  !define APP_VERSION_4 "1.0.0.0"
!endif
!define APP_NAME "Scoutdesk Desktop"
!define APP_SHORT_NAME "Scoutdesk"
!define APP_PUBLISHER "Muhammad Aleem"
!define APP_COPYRIGHT "Copyright (c) 2026 Muhammad Aleem"
!define APP_URL "https://aleemdev.vercel.app/"
!define APP_EXE "Scoutdesk.exe"
!define APP_USER_MODEL_ID "com.scoutdesk.desktop"
; Legacy key and install directory are intentionally preserved so existing installations
; upgrade in place and Windows recognises the previous version.
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Scoutdesk6"
!define APP_REG_KEY "Software\Scoutdesk\Scoutdesk Desktop"
!ifndef BUILD_DATE
  !define BUILD_DATE "20261225"
!endif

!define MUI_ICON "logo.ico"
!define MUI_UNICON "logo.ico"

Name "${APP_NAME} ${APP_VERSION}"
OutFile "Scoutdesk-Setup-x64.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Scoutdesk6"
InstallDirRegKey HKCU "${UNINSTALL_KEY}" "InstallLocation"
; Final mode spends more CPU to reduce the downloadable setup size.
SetCompressor /SOLID lzma
BrandingText "${APP_NAME} ${APP_VERSION}  |  Local-first sales workspace"

; File properties shown in Explorer / SmartScreen / antivirus consoles.
VIProductVersion "${APP_VERSION_4}"
VIAddVersionKey /LANG=1033 "ProductName" "${APP_NAME}"
VIAddVersionKey /LANG=1033 "FileDescription" "${APP_NAME} Setup"
VIAddVersionKey /LANG=1033 "CompanyName" "${APP_PUBLISHER}"
VIAddVersionKey /LANG=1033 "LegalCopyright" "${APP_COPYRIGHT}"
VIAddVersionKey /LANG=1033 "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=1033 "ProductVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=1033 "OriginalFilename" "Scoutdesk-Setup-x64.exe"
VIAddVersionKey /LANG=1033 "InternalName" "ScoutdeskSetup"
VIAddVersionKey /LANG=1033 "Comments" "Scoutdesk Desktop ${APP_VERSION} - Windows x64 installer"

; ------------------------------ Wizard artwork ------------------------------
; Graphite splash artwork on the welcome/finish screens, with a compact Scoutdesk
; header carried across the inner installation pages.
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_SMALLDESC
!define MUI_BGCOLOR "0B1221"
!define MUI_TEXTCOLOR "F1F5F9"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "art\wizard-header.bmp"
!define MUI_HEADERIMAGE_BITMAP_NOSTRETCH
!define MUI_WELCOMEFINISHPAGE_BITMAP "art\wizard-welcome.bmp"
!define MUI_WELCOMEFINISHPAGE_BITMAP_NOSTRETCH
!define MUI_FINISHPAGE_LINK_COLOR "93C5FD"

; Welcome page
!define MUI_WELCOMEPAGE_TITLE "Welcome to ${APP_NAME} ${APP_VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Bring your leads, WhatsApp campaigns and customer conversations into one private workspace.$\r$\n$\r$\nYour workspace data and activation stay on this PC. Upgrades preserve your existing data.$\r$\n$\r$\nSelect Next to review the licence agreement and continue with setup."

; Licence page
!define MUI_LICENSEPAGE_CHECKBOX
!define MUI_LICENSEPAGE_CHECKBOX_TEXT "I accept the terms of the Licence Agreement"
!define MUI_LICENSEPAGE_BUTTON "&Next >"

; Components page
!define MUI_COMPONENTSPAGE_TEXT_TOP "Choose which shortcuts Setup creates. The Scoutdesk Desktop core is always installed."
!define MUI_COMPONENTSPAGE_TEXT_COMPLIST "Select the shortcuts to create:"

; Install location page
!define MUI_DIRECTORYPAGE_TEXT_TOP "Setup will install ${APP_NAME} in the folder below. To install elsewhere, click Browse. Your workspace data is stored separately in %APPDATA%\Scoutdesk Desktop and is never placed in this folder."
!define MUI_DIRECTORYPAGE_TEXT_DESTINATION "Installation folder:"
!define MUI_DIRECTORYPAGE_VERIFYONLEAVE

; Progress page
!define MUI_INSTFILESPAGE_COLORS "F1F5F9 0B1221"
!define MUI_INSTFILESPAGE_PROGRESSBAR colored
!define MUI_INSTFILESPAGE_FINISHHEADER_TEXT "Scoutdesk Desktop is ready"
!define MUI_INSTFILESPAGE_FINISHHEADER_SUBTEXT "Your private workspace is installed on this PC."
!define MUI_INSTFILESPAGE_ABORTHEADER_TEXT "Setup was cancelled"
!define MUI_INSTFILESPAGE_ABORTHEADER_SUBTEXT "Your workspace data has been kept."

; Finish page
!define MUI_FINISHPAGE_NOREBOOTSUPPORT
!define MUI_FINISHPAGE_TITLE "Scoutdesk Desktop is installed"
!define MUI_FINISHPAGE_TEXT "${APP_NAME} ${APP_VERSION} is ready. On first launch, the activation wizard helps you sign in, activate a licence key or start a guided demonstration. Your workspace data stays on this PC.$\r$\n$\r$\nClick Finish to close Setup. You can launch Scoutdesk from the Desktop, the Start Menu, or the option below."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Launch ${APP_NAME} now"
!define MUI_FINISHPAGE_LINK "Scoutdesk - ${APP_PUBLISHER}"
!define MUI_FINISHPAGE_LINK_LOCATION "${APP_URL}"
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishPageShow

; Uninstaller pages
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Setup will remove ${APP_NAME} ${APP_VERSION} from your computer. Your workspace database, backups and activation files in %APPDATA%\Scoutdesk Desktop will be kept."
!define MUI_UNCONFIRMPAGE_TEXT_LOCATION "Application folder to remove:"

; ---------------------------------- Pages ----------------------------------
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "license.txt"
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_PAGE_CUSTOMFUNCTION_SHOW InstallProgressPageShow
!insertmacro MUI_PAGE_INSTFILES
!undef MUI_PAGE_CUSTOMFUNCTION_SHOW
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH

!insertmacro MUI_LANGUAGE "English"

; The install page keeps NSIS's native, cancellable file progress control while
; branding its header and retaining the dark splash palette used on the welcome page.
Function InstallProgressPageShow
  !insertmacro MUI_HEADER_TEXT "Installing Scoutdesk Desktop" "Preparing your local sales workspace"
FunctionEnd

; --------------------------- Finish page artwork ---------------------------
; The welcome and finish screens both use 164x314 bitmaps; swap in the "ALL SET"
; artwork when the completion page is shown so the wizard closes on a distinct note.
Function FinishPageShow
  InitPluginsDir
  File "/oname=$PLUGINSDIR\scoutdesk-finish.bmp" "art\wizard-finish.bmp"
  ${If} $mui.FinishPage.Image.Bitmap != 0
    ${NSD_FreeImage} $mui.FinishPage.Image.Bitmap
  ${EndIf}
  ${NSD_SetStretchedImage} $mui.FinishPage.Image "$PLUGINSDIR\scoutdesk-finish.bmp" $mui.FinishPage.Image.Bitmap
FunctionEnd

; ------------------------------- Initialisation -------------------------------
Function .onInit
  SetShellVarContext current
  ReadRegStr $R0 HKCU "${UNINSTALL_KEY}" "DisplayVersion"
  ReadRegStr $R1 HKCU "${UNINSTALL_KEY}" "InstallLocation"
  StrCmp $R0 "" initDone
  IfSilent initDone
  StrCmp $R0 "${APP_VERSION}" sameVersion

  ; Older (or newer) installation found: confirm an in-place upgrade.
  MessageBox MB_OKCANCEL|MB_ICONINFORMATION "${APP_NAME} ${APP_VERSION} will upgrade the installed version $R0 in:$\r$\n$R1$\r$\n$\r$\nSetup will close Scoutdesk before replacing program files. Your workspace data, backups and activation in %APPDATA%\Scoutdesk Desktop are kept.$\r$\n$\r$\nContinue with the upgrade?" IDOK initDone
  Abort "Setup was cancelled. Your existing installation was not changed."

sameVersion:
  MessageBox MB_OKCANCEL|MB_ICONINFORMATION "${APP_NAME} ${APP_VERSION} is already installed in:$\r$\n$R1$\r$\n$\r$\nContinue to repair or reinstall it? Your workspace data is kept." IDOK initDone
  Abort "Setup was cancelled. Your existing installation was not changed."

initDone:
  ; Silent upgrades skip wizard pages, so close/check the app here for both
  ; interactive and silent runs. Only existing installations reach this path.
  StrCmp $R0 "" initComplete
  Call CloseScoutdeskBeforeInstall
initComplete:
FunctionEnd

; Close the old app before NSIS copies files Electron otherwise keeps locked.
; A process running at a higher Windows integrity level cannot be terminated by
; a per-user setup; stop here with a retry prompt instead of showing file errors.
Function CloseScoutdeskBeforeInstall
closeRetry:
  MessageBox MB_OK|MB_ICONINFORMATION "Scoutdesk will close now so Setup can safely update its files. Your workspace data is kept."
  ExecWait '"$SYSDIR\taskkill.exe" /F /T /IM ${APP_EXE}' $0
  Sleep 1000
  nsExec::ExecToStack '"$SYSDIR\tasklist.exe" /FI "IMAGENAME eq ${APP_EXE}" /NH'
  Pop $R0
  Pop $R1
  StrCpy $R2 $R1 13
  StrCmp $R2 "${APP_EXE}" closeFailed closeDone
closeFailed:
  IfSilent closeAbort
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Setup could not close Scoutdesk. Close it manually, then select Retry. This can happen when Scoutdesk is running with administrator permissions." IDRETRY closeRetry
closeAbort:
  Abort "Close Scoutdesk before Setup can replace its program files."
closeDone:
FunctionEnd

; ------------------------------- Install sections -------------------------------
Section "Scoutdesk Desktop core and local engine (required)" SecCore
  SectionIn RO
  SetShellVarContext current

  ; Remove previous program files in place (never the user's data folder) so renamed
  ; or removed resources do not linger after an upgrade.
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"

  SetOutPath "$INSTDIR"
  DetailPrint "Copying Scoutdesk Desktop ${APP_VERSION} to $INSTDIR ..."
  SetDetailsPrint both
  File /r "dist\*"
  File "logo.ico"

  ; Remove the legacy flat Start Menu shortcut created by older installers.
  Delete "$SMPROGRAMS\Scoutdesk.lnk"

  DetailPrint "Registering the application and its uninstaller..."
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "${APP_NAME} ${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLInfoAbout" "${APP_URL}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "URLUpdateInfo" "${APP_URL}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\logo.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallDate" "${BUILD_DATE}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Comments" "${APP_NAME} ${APP_VERSION} - local-first CRM, WhatsApp automation and AI sales workspace"
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1

  ; Product registration values used by the desktop shell for Windows integration.
  WriteRegStr HKCU "${APP_REG_KEY}" "ProductName" "${APP_NAME}"
  WriteRegStr HKCU "${APP_REG_KEY}" "Version" "${APP_VERSION}"
  WriteRegStr HKCU "${APP_REG_KEY}" "Publisher" "${APP_PUBLISHER}"
  WriteRegStr HKCU "${APP_REG_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APP_REG_KEY}" "AppUserModelId" "${APP_USER_MODEL_ID}"

  ; Add/Remove Programs size estimate (KB) computed after extraction.
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" $0

  DetailPrint "Core application installed successfully."
SectionEnd

Section "Desktop shortcut" SecDesktop
  SetShellVarContext current
  DetailPrint "Creating Desktop shortcut..."
  CreateShortCut "$DESKTOP\Scoutdesk.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\logo.ico" 0 SW_SHOWNORMAL "" "Scoutdesk Desktop - local-first sales workspace"
SectionEnd

Section "Start Menu shortcuts" SecStartMenu
  SetShellVarContext current
  DetailPrint "Creating Start Menu shortcuts..."
  Delete "$SMPROGRAMS\Scoutdesk.lnk"
  CreateDirectory "$SMPROGRAMS\Scoutdesk"
  CreateShortCut "$SMPROGRAMS\Scoutdesk\Scoutdesk.lnk" "$INSTDIR\${APP_EXE}" "" "$INSTDIR\logo.ico" 0 SW_SHOWNORMAL "" "Scoutdesk Desktop - local-first sales workspace"
  CreateShortCut "$SMPROGRAMS\Scoutdesk\Uninstall Scoutdesk.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\logo.ico" 0
SectionEnd

; Component descriptions shown in the Components page.
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "Installs the Scoutdesk Desktop shell (Electron 45), the Node 24 local worker, the React workspace, the local SQLite data store, the Chromium automation runtime and the first-run activation wizard."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesktop} "Adds a Scoutdesk shortcut to your Windows Desktop."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStartMenu} "Adds a Scoutdesk folder with the application and uninstall shortcuts to the Start Menu."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

; ------------------------------- Uninstaller -------------------------------
Function un.onInit
  SetShellVarContext current
FunctionEnd

Section "Uninstall"
  SetShellVarContext current

  DetailPrint "Removing shortcuts..."
  Delete "$DESKTOP\Scoutdesk.lnk"
  Delete "$SMPROGRAMS\Scoutdesk\Scoutdesk.lnk"
  Delete "$SMPROGRAMS\Scoutdesk\Uninstall Scoutdesk.lnk"
  RMDir "$SMPROGRAMS\Scoutdesk"
  Delete "$SMPROGRAMS\Scoutdesk.lnk"

  DetailPrint "Removing application registration..."
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  DeleteRegKey HKCU "${APP_REG_KEY}"
  DeleteRegKey HKCU "Software\Scoutdesk"

  ; Only remove program files if this really is a Scoutdesk install folder. The
  ; workspace database, backups and activation live under %APPDATA%\Scoutdesk Desktop
  ; and are deliberately left in place.
  IfFileExists "$INSTDIR\resources\app\desktop\main.cjs" 0 done
  DetailPrint "Removing application files (workspace data and backups are kept)..."
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\${APP_EXE}"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$INSTDIR\logo.ico"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\LICENSES.chromium.html"
  RMDir "$INSTDIR"
  done:

  DetailPrint "Uninstall complete. Workspace data in %APPDATA%\Scoutdesk Desktop was not removed."
SectionEnd
