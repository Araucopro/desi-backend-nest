# Diario contable: migraciones en Railway con PowerShell

Las bases vinculadas a `multitenant` y `main` se verifican y migran por separado.
No asumir que comparten base, esquema ni historial. En la entrega de estos cambios
ambas están **pendientes de aplicar o verificar**: solo se han migrado bases de
prueba locales.

## Migraciones requeridas antes de iniciar la versión corregida

| Migración | Archivo | Efecto |
| --- | --- | --- |
| `AddExpenseApproved1795800000000` | `src/datasource/migrations/1795800000000-AddExpenseApproved.ts` | Agrega `Expense.approved`; aprueba gastos anteriores y deja los nuevos pendientes. |
| `SeedDiarioPermissions1795801000000` | `src/datasource/migrations/1795801000000-SeedDiarioPermissions.ts` | Registra `reports:diario:read` y `expenses:approve`, asignados inicialmente solo a `TENANT_ADMIN`. |

El administrador puede delegar estos permisos a otros roles. Sin
`stores:bypass-scope`, el diario solo muestra tiendas con asignación vigente al
usuario; solicitar otra tienda o aprobar sus gastos devuelve 403. El permiso
contable con scope `ALL` no elimina la restricción por tienda.

## Procedimiento

1. Usa una copia del repositorio que contenga **estas correcciones y ambas
   migraciones**. No cambies a una rama antigua para ejecutar el CLI: usa los
   archivos de la versión que se va a desplegar. Integra los cambios en la rama
   que corresponda antes de desplegarla.
2. En Railway identifica la base PostgreSQL vinculada al backend de
   `multitenant`. Copia su URL **pública**, accesible desde tu PC, con las
   credenciales del propietario de esa misma base. No uses una URL HTTP del
   backend ni una dirección `railway.internal`. No pegues credenciales en el chat.
3. En PowerShell, desde la raíz del repositorio, ejecuta:

   ```powershell
   .\scripts\migrate-diario.ps1 -Entorno multitenant
   ```

   El script, en orden:

   - ejecuta `npm run build` porque TypeORM carga `dist`;
   - solicita la URL de forma oculta y la selecciona mediante
     `MIGRATION_DATABASE_URL`, sin cambiar `DATABASE_URL` de runtime;
   - muestra servidor y base sin credenciales, ejecuta
     `npm run migration:show` y permite revisar las pendientes;
   - solicita escribir el nombre del entorno para confirmar que el destino y
     las pendientes son correctos;
   - ejecuta `npm run migration:run`, que aplica **todas** las pendientes;
   - vuelve a ejecutar `migration:show` y exige `[X]` para ambas migraciones;
   - limpia la conexión temporal incluso si falla (si ya existía una variable de
     migraciones, restaura su valor anterior).

   Si falla algún paso, detente y revisa el error. Si una migración figura `[X]`
   pero falta la columna o los permisos, verifica conexión, esquema e historial
   antes de reparar nada. No uses `migration:fresh`, `schema:drop` ni
   `synchronize: true`, ni amplíes los permisos de `app_runtime`.
4. Una vez aplicadas, despliega/inicia la versión corregida de ese backend y
   comprueba en ese entorno:

   - como administrador, `GET /reports/diario?mes=2026-11` responde 200 y solo
     incluye información de su tenant;
   - un gasto nuevo aparece pendiente; `PATCH /expenses/{uuid}/aprobar` lo
     aprueba sin cambiar montos, y repetir la petición mantiene el resultado;
   - un usuario sin permisos recibe 403 en ambas rutas;
   - un usuario con permisos delegados solo puede consultar y aprobar gastos de
     sus tiendas asignadas;
   - el UUID de un gasto de otro tenant devuelve 404 al intentar aprobarlo.

   Usa un gasto controlado de prueba al verificar la aprobación. No declares el
   entorno listo basándote únicamente en compilación, despliegue o tests locales.
5. Repite el procedimiento con la URL pública del propietario de la base
   vinculada al backend de `main`:

   ```powershell
   .\scripts\migrate-diario.ps1 -Entorno main
   ```

   Revisa nuevamente `[X]` y el comportamiento del backend de `main`.

`railway.json` ya configura `npm run migration:run` como comando pre-deploy. Si
ese paso está activo en Railway y usa la conexión correcta del propietario, puede
haber aplicado las migraciones: confírmalo con `migration:show`; TypeORM no vuelve
a ejecutar las registradas. La conexión privilegiada pertenece exclusivamente
al CLI de migraciones y no debe reemplazar la conexión runtime de la API.
