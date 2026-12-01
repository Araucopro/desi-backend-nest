param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('multitenant', 'main')]
    [string]$Entorno
)

$ErrorActionPreference = 'Stop'
$migrationNames = @(
    'AddExpenseApproved1795800000000',
    'SeedDiarioPermissions1795801000000'
)
$previousMigrationUrl = $env:MIGRATION_DATABASE_URL
$migrationSecret = $null
$migrationConnection = $null

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    # El CLI carga dist; compilar antes de seleccionar la conexión.
    npm run build
    if ($LASTEXITCODE -ne 0) { throw 'Falló build. No se ejecutaron migraciones.' }
    foreach ($migrationFile in @(
        '1795800000000-AddExpenseApproved.js',
        '1795801000000-SeedDiarioPermissions.js'
    )) {
        if (-not (Test-Path -LiteralPath (Join-Path 'dist/datasource/migrations' $migrationFile))) {
            throw 'Esta versión no contiene las dos migraciones del Diario. Usa el código corregido.'
        }
    }

    Write-Host "Destino solicitado: Railway / $Entorno"
    $migrationSecret = Read-Host 'URL PostgreSQL PUBLICA del propietario de esa misma base (entrada oculta)' -AsSecureString
    $migrationConnection = [System.Net.NetworkCredential]::new('', $migrationSecret).Password
    $migrationUri = $null
    if (-not [System.Uri]::TryCreate($migrationConnection, [System.UriKind]::Absolute, [ref]$migrationUri)) {
        throw 'La conexión debe ser una URL PostgreSQL válida.'
    }
    if ($migrationUri.Scheme -notin @('postgres', 'postgresql') -or -not $migrationUri.Host) {
        throw 'Se requiere una URL PostgreSQL, no el dominio HTTP del backend.'
    }
    if ($migrationUri.Host.EndsWith('.railway.internal')) {
        throw 'Desde esta PC utiliza la URL pública de PostgreSQL, no railway.internal.'
    }
    $env:MIGRATION_DATABASE_URL = $migrationConnection
    Write-Host ("Servidor: {0}:{1} | Base: {2}" -f $migrationUri.Host, $migrationUri.Port, $migrationUri.AbsolutePath)
    $migrationUri = $null
    $migrationConnection = $null

    npm run migration:show
    if ($LASTEXITCODE -ne 0) { throw 'Falló migration:show. Revisa el error antes de continuar.' }
    Write-Host 'migration:run aplica TODAS las pendientes mostradas, no solo las del Diario.'
    $confirmedEnvironment = Read-Host "Revisa servidor, base y pendientes. Escribe $Entorno para continuar"
    if ($confirmedEnvironment -cne $Entorno) { throw 'Operación cancelada sin aplicar migraciones.' }

    npm run migration:run
    if ($LASTEXITCODE -ne 0) { throw 'Falló migration:run. Detén el despliegue y revisa el error.' }

    $migrationState = @(npm run migration:show)
    $showExitCode = $LASTEXITCODE
    $migrationState | ForEach-Object { Write-Host $_ }
    if ($showExitCode -ne 0) { throw 'Falló la verificación migration:show.' }
    $plainState = (($migrationState -join "`n") -replace '\x1B\[[0-?]*[ -/]*[@-~]', '')
    foreach ($migrationName in $migrationNames) {
        if ($plainState -notmatch ('(?m)^\s*\[X\][^\r\n]*' + [regex]::Escape($migrationName) + '\s*$')) {
            throw "No se confirmó [X] para $migrationName. Revisa conexión, esquema e historial."
        }
    }
    Write-Host "Ambas migraciones figuran [X] en $Entorno. Falta comprobar el comportamiento del backend en ese entorno."
}
finally {
    if ($null -eq $previousMigrationUrl) {
        Remove-Item Env:MIGRATION_DATABASE_URL -ErrorAction SilentlyContinue
    }
    else {
        $env:MIGRATION_DATABASE_URL = $previousMigrationUrl
    }
    if ($migrationSecret) { $migrationSecret.Dispose() }
    $migrationSecret = $null
    $migrationConnection = $null
    $migrationUri = $null
    $previousMigrationUrl = $null
    Pop-Location
}
