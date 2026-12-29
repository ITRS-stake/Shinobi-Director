$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
Add-Type -AssemblyName System.Drawing
$bitmap=[System.Drawing.Bitmap]::new(64,64)
$g=[Drawing.Graphics]::FromImage($bitmap)
$g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TranslateTransform(32,32)
$brush=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,104,62))
$points=[Drawing.Point[]]@([Drawing.Point]::new(0,-32),[Drawing.Point]::new(13,-22),[Drawing.Point]::new(5,-6),[Drawing.Point]::new(-1,-9),[Drawing.Point]::new(-9,-4))
for($i=0;$i -lt 4;$i++){$g.FillPolygon($brush,$points);$g.RotateTransform(90)}
$g.FillEllipse([Drawing.Brushes]::Bisque,-5,-5,10,10)
$ico=[Drawing.Icon]::FromHandle($bitmap.GetHicon())
$f=[IO.File]::Create((Join-Path $PSScriptRoot 'studio.ico'))
try{$ico.Save($f)}finally{$f.Dispose();$ico.Dispose();$brush.Dispose();$g.Dispose();$bitmap.Dispose()}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /win32icon:studio.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll "/out:忍界导播台.exe" Launcher.cs Floating.cs
if($LASTEXITCODE){throw 'Launcher compile failed'}
