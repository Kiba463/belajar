param([switch]$Deploy)
$base = Split-Path -Parent $MyInvocation.MyCommand.Path
$backup = Join-Path $base "_backup_cosmic_v1"
$vercel = "C:\Users\Kiba\AppData\Roaming\npm\vercel.cmd"
foreach ($f in @("index.html", "chat.html", "style.css", "chat.css", "vercel.json")) {
  $src = Join-Path $backup $f
  if (Test-Path $src) { Copy-Item -Path $src -Destination (Join-Path $base $f) -Force }
}
Write-Output "Rollback ke _backup_cosmic_v1 selesai."
if ($Deploy) { cmd /c "cd /d `"$base`" && `"$vercel`" --prod --yes" }