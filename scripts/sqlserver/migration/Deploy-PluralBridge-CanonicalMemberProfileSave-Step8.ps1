[CmdletBinding()]
param(
    [string]$RepoRoot = 'H:\Src\Needs of the Many\PluralBridge',
    [string]$ZipPath = 'C:\Users\stacy\Downloads\dev\PluralBridge-CanonicalMemberProfileSave-Step8.zip'
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Get-NormalizedHash([string]$Path) {
    $content = [System.IO.File]::ReadAllText($Path).Replace("`r`n", "`n")
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($content)
        return ([System.BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant()
    } finally { $sha.Dispose() }
}

$expected = @(
    'api/PluralBridge.Api/PluralBridge.Api/Controllers/AnchorMemberProfileSave.cs'
    'api/PluralBridge.Api/PluralBridge.Api/Controllers/MeController.cs'
    'api/PluralBridge.Api.Tests/PlacementInheritanceTests.cs'
)
Write-Host 'Step 8.1: Validate repository, repair branch, ZIP and .NET SDK.'
if (-not (Test-Path -LiteralPath $RepoRoot -PathType Container)) { throw "Repository missing: $RepoRoot" }
if (-not (Test-Path -LiteralPath $ZipPath -PathType Leaf)) { throw "ZIP missing: $ZipPath" }
$null = Get-Command git -ErrorAction Stop
$null = Get-Command dotnet -ErrorAction Stop
$branch = & git -C $RepoRoot rev-parse --abbrev-ref HEAD
if ($LASTEXITCODE -ne 0 -or $branch -ne 'repair/canonical-anchor-architecture') { throw "Wrong branch: $branch" }
$project = Join-Path $RepoRoot 'api\PluralBridge.Api.Tests\PluralBridge.Api.Tests.csproj'
if (-not (Test-Path -LiteralPath $project -PathType Leaf)) { throw "Test project missing: $project" }

$stage = Join-Path ([System.IO.Path]::GetTempPath()) ('PluralBridge-Step8-' + [guid]::NewGuid().ToString('N'))
$backup = Join-Path 'C:\Users\stacy\Downloads\dev\Archive' ('PluralBridge-Step8-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$installStarted = $false
try {
    Write-Host 'Step 8.2: Verify all source and package hashes before changing files.'
    Expand-Archive -LiteralPath $ZipPath -DestinationPath $stage
    $manifest = @(Get-Content -LiteralPath (Join-Path $stage 'manifest.json') -Raw | ConvertFrom-Json)
    if ($manifest.Count -ne $expected.Count) { throw 'Unexpected manifest entry count.' }
    foreach ($rel in $expected) {
        $entries = @($manifest | Where-Object { $_.Path -ceq $rel })
        if ($entries.Count -ne 1) { throw "Missing or duplicate manifest entry: $rel" }
        $entry = $entries[0]
        $target = Join-Path $RepoRoot $rel
        $source = Join-Path $stage $rel
        if (-not (Test-Path -LiteralPath $target -PathType Leaf)) { throw "Source missing: $target" }
        if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw "Package file missing: $source" }
        if ((Get-NormalizedHash $target) -ne $entry.Before) { throw "Repository file has changed: $rel" }
        if ((Get-NormalizedHash $source) -ne $entry.After) { throw "Package hash mismatch: $rel" }
    }
    Write-Host 'Step 8.3: Back up original source files and install complete replacements.'
    foreach ($rel in $expected) {
        $dest = Join-Path $backup $rel
        $null = New-Item -ItemType Directory -Force -Path (Split-Path -Parent $dest)
        Copy-Item -LiteralPath (Join-Path $RepoRoot $rel) -Destination $dest
    }
    $installStarted = $true
    foreach ($rel in $expected) {
        Copy-Item -LiteralPath (Join-Path $stage $rel) -Destination (Join-Path $RepoRoot $rel) -Force
    }
    Write-Host 'Step 8.4: Build and run API tests.'
    & dotnet test $project
    if ($LASTEXITCODE -ne 0) { throw "API tests failed with exit code $LASTEXITCODE." }
    Write-Host 'STEP 8 API INSTALLATION AND TESTS COMPLETE'
    Write-Host "Original files backed up at: $backup"
    Write-Host 'No SQL executed. No Git commit or push performed.'
} catch {
    if ($installStarted) {
        Write-Host 'Restoring original source files after installation or test failure.'
        foreach ($rel in $expected) {
            Copy-Item -LiteralPath (Join-Path $backup $rel) -Destination (Join-Path $RepoRoot $rel) -Force
        }
        Write-Host 'Original source files restored.'
    }
    throw
} finally {
    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
}
