$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$base='Shinobi-Director-v0.3.3-win-x64'
$release=[IO.Directory]::CreateDirectory((Join-Path $PSScriptRoot '../releases')).FullName
$file=Join-Path $release ($base+'.zip')
$paths=@('LICENSE','THIRD_PARTY_NOTICES.md','catalog-images.json','忍界导播台.exe','使用说明.md','runtime/node.exe','runtime/LICENSE.txt','server.mjs','demo.mjs','feed.mjs','web/index.html','web/app.js','web/art.js','web/overview.js','web/overview.css','web/fixtures.js','web/style.css','web/logo.svg','web/items.json')
$assets=Get-ChildItem web/catalog,web/grades -File -Recurse -Filter '*.webp'
if($assets.Count -ne 617){throw 'Check assets before packaging'}
$manifest=Get-Content -Raw -LiteralPath catalog-images.json | ConvertFrom-Json
if($manifest.Count -ne 617){throw 'Invalid asset manifest'}
foreach($item in $manifest){
  if((Get-FileHash -LiteralPath (Join-Path 'web' $item.file)).Hash -ne $item.sha256){throw "Asset mismatch $($item.file)"}
}
if((Get-AuthenticodeSignature runtime/node.exe).Status -ne 'Valid'){throw 'Invalid Node.js signature'}
$paths+=$assets|ForEach-Object {[System.IO.Path]::GetRelativePath($PSScriptRoot,$_.FullName).Replace('\','/')}
$zip=[IO.Compression.ZipFile]::Open($file,[IO.Compression.ZipArchiveMode]::Create,[Text.Encoding]::UTF8)
try{
  foreach($relative in $paths){
    $path=Join-Path $PSScriptRoot $relative
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$path,"$base/$relative",[IO.Compression.CompressionLevel]::Optimal)|Out-Null
  }
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,(Join-Path $PSScriptRoot 'docs/obs-layout.png'),"$base/obs-layout.png")|Out-Null
}finally{$zip.Dispose()}
[IO.Compression.ZipFile]::ExtractToDirectory($file,$release)
foreach($relative in $paths){
  if((Get-FileHash -LiteralPath $relative).Hash -ne (Get-FileHash -LiteralPath (Join-Path $release "$base/$relative")).Hash){throw "File mismatch $relative"}
}
if((Get-FileHash docs/obs-layout.png).Hash -ne (Get-FileHash (Join-Path $release "$base/obs-layout.png")).Hash){throw 'Preview mismatch'}
"Verified $($paths.Count+1) files"
Get-Item $file|Select-Object Name,Length
$hash=(Get-FileHash -LiteralPath $file).Hash.ToLowerInvariant()
"$hash  $base.zip" | Set-Content -LiteralPath (Join-Path $release "$base-SHA256SUMS.txt") -Encoding ascii
$hash
