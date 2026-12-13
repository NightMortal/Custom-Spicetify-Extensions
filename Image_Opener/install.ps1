function Test-CommandExists {
    param ($command)
    return [bool](Get-Command $command -ErrorAction SilentlyContinue)
}

if (-not (Test-CommandExists "spicetify")) {
    Write-Host "Error: Spicetify not found. Install it first: https://spicetify.app/docs/getting-started" -ForegroundColor Red
    exit 1
}

$url = "https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Image_Opener/Image_Opener.js"
$defaultDir = Join-Path $env:APPDATA "spicetify\Extensions"
$extensionsDir = ""

# `spicetify -c` prints the config file path.
$configPath = ""
try {
    $configPath = (spicetify -c 2>$null | Select-Object -First 1)
} catch {
    $configPath = ""
}

if ($configPath -and (Test-Path $configPath)) {
    $extLine = Get-Content -Path $configPath | Select-String '^\s*extensions_path\s*=' | Select-Object -First 1
    if ($extLine) {
        $extensionsDir = (($extLine.Line -split '=', 2)[1]).Trim()
    }
}

if ([string]::IsNullOrWhiteSpace($extensionsDir)) {
    $extensionsDir = $defaultDir
}

if (-not (Test-Path $extensionsDir)) {
    try {
        New-Item -Path $extensionsDir -ItemType Directory -Force | Out-Null
    } catch {
        Write-Host "Error: Failed to create extensions directory" -ForegroundColor Red
        exit 1
    }
}

$extensionFile = Join-Path $extensionsDir "Image_Opener.js"

if (-not (Test-Path $extensionFile)) {
    try {
        Invoke-WebRequest -Uri $url -OutFile $extensionFile -UseBasicParsing -ErrorAction Stop
    } catch {
        Write-Host "Error: Failed to download extension" -ForegroundColor Red
        exit 1
    }

    if (-not (Test-Path $extensionFile) -or (Get-Item $extensionFile).Length -eq 0) {
        Write-Host "Error: Downloaded file is empty or missing" -ForegroundColor Red
        Remove-Item $extensionFile -ErrorAction SilentlyContinue
        exit 1
    }
}

$configured = @(spicetify config 2>$null | Select-String "Image_Opener\.js").Count -gt 0
if ($configured) {
    Write-Host "Success: Image_Opener already installed and configured" -ForegroundColor Green
    exit 0
}

spicetify config extensions Image_Opener.js
if ($LASTEXITCODE -ne 0) {
    Write-Host "Error: Failed to configure spicetify" -ForegroundColor Red
    exit 1
}

spicetify apply
if ($LASTEXITCODE -ne 0) {
    Write-Host "Error: Failed to apply configuration" -ForegroundColor Red
    exit 1
}

Write-Host "Success: Image_Opener installed" -ForegroundColor Green
