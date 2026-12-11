@echo off
setlocal
cd /d "%~dp0" || exit /b 1
if not exist ".build" mkdir ".build" || exit /b 1
set "fw=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319"
set "metadata=%SystemRoot%\System32\WinMetadata"
"%fw%\csc.exe" /nologo /out:".build\studio-view.exe" ^
  /r:System.Drawing.dll /r:"%fw%\System.Runtime.WindowsRuntime.dll" /r:"%fw%\System.Runtime.dll" ^
  /r:"%fw%\System.Runtime.InteropServices.WindowsRuntime.dll" ^
  /r:"%metadata%\Windows.Media.winmd" /r:"%metadata%\Windows.Graphics.winmd" ^
  /r:"%metadata%\Windows.Storage.winmd" /r:"%metadata%\Windows.Foundation.winmd" ^
  /r:"%metadata%\Windows.Globalization.winmd" /r:"%fw%\WPF\UIAutomationClient.dll" ^
  /r:"%fw%\WPF\UIAutomationTypes.dll" /r:"%fw%\WPF\WindowsBase.dll" WindowsStudioPage.cs
exit /b %errorlevel%
