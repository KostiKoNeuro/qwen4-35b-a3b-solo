@echo off
cd /d "%~dp0"
rem Build SnowDecember.exe with the .NET Framework C# compiler (no SDK needed)
set GAC64=C:\Windows\Microsoft.NET\assembly\GAC_64
set GACMS=C:\Windows\Microsoft.NET\assembly\GAC_MSIL
set FW=C:\Windows\Microsoft.NET\Framework64\v4.0.30319
"%FW%\csc.exe" -nologo -target:winexe -out:SnowDecember.exe ^
  -r:"%GAC64%\PresentationCore\v4.0_4.0.0.0__31bf3856ad364e35\PresentationCore.dll" ^
  -r:"%GACMS%\PresentationFramework\v4.0_4.0.0.0__31bf3856ad364e35\PresentationFramework.dll" ^
  -r:"%GACMS%\WindowsBase\v4.0_4.0.0.0__31bf3856ad364e35\WindowsBase.dll" ^
  -r:"%FW%\System.Drawing.dll" ^
  -r:"%FW%\System.Windows.Forms.dll" ^
  -r:"%FW%\System.dll" ^
  Program.cs
if errorlevel 1 (echo BUILD FAILED & exit /b 1)
echo BUILD OK: SnowDecember.exe