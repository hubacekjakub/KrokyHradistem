param(
    [Parameter(Mandatory = $true)][string]$InputModel,
    [Parameter(Mandatory = $true)][string]$OutputGlb,
    [ValidateSet("mobile", "desktop", "hero")][string]$Preset = "mobile",
    [switch]$BakeNormals,
    [switch]$Ktx2,
    [string]$Poster = "",
    [string]$Report = ""
)

$ErrorActionPreference = "Stop"

# Auto-locate Blender executable
$Blender = $env:BLENDER_BIN
if (-not $Blender) {
    $cmd = Get-Command blender -ErrorAction SilentlyContinue
    if ($cmd) { $Blender = $cmd.Source }
}
if (-not $Blender) {
    $found = Get-ChildItem "C:\Program Files\Blender Foundation" -Recurse -Filter "blender.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { $Blender = $found.FullName }
}
if (-not $Blender -or -not (Test-Path $Blender)) {
    throw "Blender executable not found. Set `$env:BLENDER_BIN to your blender.exe path and re-run."
}

$ScriptPath = Join-Path $PSScriptRoot "convert_scan.py"
$BlenderArgs = @("--background", "--python", $ScriptPath, "--", $InputModel, $OutputGlb, "--preset", $Preset)
if ($BakeNormals) { $BlenderArgs += "--bake-normals" }
if ($Poster) { $BlenderArgs += @("--render-poster", $Poster) }
if ($Report) { $BlenderArgs += @("--report", $Report) }

Write-Host "Running Blender: $Blender $($BlenderArgs -join ' ')"
& $Blender @BlenderArgs
if ($LASTEXITCODE -ne 0) { throw "Blender conversion failed ($LASTEXITCODE)" }

if ($Ktx2) {
    Write-Host "Applying KTX2/Basis GPU texture compression via @gltf-transform/cli..."
    $TempKtx = "$OutputGlb.ktx2.glb"
    & npx --yes @gltf-transform/cli@latest optimize $OutputGlb $TempKtx --texture-compress ktx2 --compress draco
    if ($LASTEXITCODE -ne 0) { throw "gltf-transform KTX2 pass failed ($LASTEXITCODE)" }
    Move-Item -Force $TempKtx $OutputGlb
}

Write-Host "Done: $OutputGlb ($([math]::Round((Get-Item $OutputGlb).Length / 1KB, 1)) KB)"
