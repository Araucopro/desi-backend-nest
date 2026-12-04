# Pre-Balance: correcciones y migraciones

## Contrato y comportamiento

- GET /reports/prebalance y GET /reports/prebalance/datos requieren storeId para usuarios sin stores:bypass-scope. Se valida que la tienda est? asignada; sin tienda se devuelve 403.
- Los usuarios con alcance limitado no leen la fila global del tenant como respaldo de una tienda. Si no existe una fila propia, reciben valores por defecto con guardado: false. Los administradores conservan el respaldo global.
- Los reversos del costo de venta conservan su signo negativo. Una devoluci?n de ingreso -1000 y costo -600 produce utilidad -400, tambi?n si la venta ocurri? el a?o anterior.
- Se conserva el contrato existente: descripciones de hasta 255 caracteres y montos editables con decimales. La persistencia usa numeric(14,2); el reporte conserva su redondeo de presentaci?n a CLP.
- La documentaci?n remota consultada el 2026-12-04 todav?a no expon?a Pre-Balance. Los DTO y Swagger de esta rama definen la feature; no se guardaron copias del contrato remoto.

## Migraciones requeridas antes de iniciar la nueva versi?n

| Archivo en src/datasource/migrations | Efecto |
| --- | --- |
| 1795802000000-AddStorePpmRate.ts | Agrega Store.ppmRate. |
| 1795803000000-CreatePreBalanceTables.ts | Crea PreBalanceData y FixedAsset con ?ndices y RLS. |
| 1795804000000-SeedPreBalancePermissions.ts | Registra permisos y los asigna a TENANT_ADMIN. |
| 1795805000000-FixPreBalanceSchema.ts | Agrega createdAt/updatedAt a PreBalanceData, alinea montos a numeric(14,2) y ampl?a FixedAsset.descripcion a 255. |

Se conserva intacta la migraci?n original y se agrega una correctiva para instalaciones nuevas o previamente migradas. Su rollback rechaza descripciones largas o montos fraccionarios que perder?an informaci?n al volver al esquema anterior.

## Estado verificado el 2026-12-04

Proyecto Railway: Arauco Pro (24531d62-f2f8-4cd3-9cb0-c1b9895333f6).

| Entorno | Servicio backend / PostgreSQL | Resultado |
| --- | --- | --- |
| dev | backend multitenant / db multitenant | Las cuatro migraciones aplicadas; migration:show con [X]; sin pendientes. |
| production | backend nuevo / Postgres Nuevo | Las cuatro migraciones aplicadas; migration:show con [X]; sin pendientes. |

Se verificaron por separado las conexiones p?blicas PostgreSQL del propietario contra el host, puerto y base configurados en cada backend. No se modificaron las variables de runtime ni se inici? un despliegue.

En cada base se comprobaron timestamps, precisi?n decimal, descripciones de 255 caracteres, permisos de administradores y RLS habilitado/forzado. Se ejecut? el servicio corregido contra cada base para consultar el reporte y comprobar el rechazo 403 sin alcance global. Las escrituras de comprobaci?n usaron UUID aislados dentro de una transacci?n revertida; se confirm? que no quedaron registros de prueba.

Estas verificaciones usaron el c?digo compilado localmente contra las bases de Railway. No equivalen a desplegar la correcci?n ni a verificar los endpoints HTTP de esa nueva versi?n.

## Verificaci?n reproducible

- npm run build
- node node_modules/typescript/bin/tsc --noEmit --incremental false
- npm test -- --runInBand
- npm run test:integration -- --runTestsByPath src/test/integration/pre-balance.integration-spec.ts

La suite unitaria completa pas?: 92 suites, 946 tests. Las tres pruebas de PostgreSQL pasaron en una instancia local temporal y aislada (puerto 55433, base arauco_prebalance_test): instalaci?n de migraciones, actualizaci?n del esquema original preservando datos y persistencia real de montos/descripciones/timestamps.

La prueba de integraci?n usa el arn?s existente: recrea ?nicamente el esquema de una base cuyo nombre termina en _test. Configurar sus variables de conexi?n para una base local de pruebas; nunca usar las conexiones de dev o producci?n de Railway para ese arn?s.

## Comandos PowerShell para aplicar o verificar en otro entorno

Seleccionar una sola base por ejecuci?n y repetir para cada entorno. La URL debe ser la conexi?n PostgreSQL p?blica del propietario de esa misma base, no el dominio HTTP del backend. No pegar credenciales en el chat.

```powershell
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Fall? el build' }
$conexionMigracion = Read-Host 'URL PostgreSQL p?blica del propietario del entorno destino' -AsSecureString
$env:MIGRATION_DATABASE_URL = [System.Net.NetworkCredential]::new('', $conexionMigracion).Password
try {
    npm run migration:show
    if ($LASTEXITCODE -ne 0) { throw 'Fall? migration:show' }
    # Revisar las pendientes antes de ejecutar el siguiente comando.
    # migration:run aplica TODAS las pendientes, no solo Pre-Balance.
    npm run migration:run
    if ($LASTEXITCODE -ne 0) { throw 'Fall? migration:run; revisar el error' }
    npm run migration:show
    if ($LASTEXITCODE -ne 0) { throw 'Fall? la verificaci?n final' }
} finally {
    Remove-Item Env:MIGRATION_DATABASE_URL -ErrorAction SilentlyContinue
    $conexionMigracion = $null
}
```

Confirmar las cuatro migraciones con [X] y comprobar lectura, guardado y permisos del reporte en ese entorno. Si una migraci?n figura aplicada pero faltan columnas, revisar conexi?n, esquema e historial antes de repararla. No ejecutar schema:drop, migration:fresh ni synchronize: true en bases existentes.
