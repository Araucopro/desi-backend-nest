import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { IncomeStatementQueryDto } from './dto/income-statement-query.dto';
import { IncomeStatementDto } from './dto/income-statement.dto';
import { ReportsSaleFilterDto } from './dto/report-salesFilter.dto';
import { SalesReportResponseDto } from './dto/sales-report.dto';
import { DiarioQueryDto } from './dto/diario-query.dto';
import { DiarioDto } from './dto/diario.dto';
import { PreBalanceQueryDto } from './dto/pre-balance-query.dto';
import { PreBalanceDto } from './dto/pre-balance.dto';
import {
  CreateFixedAssetDto,
  FixedAssetDto,
  FixedAssetQueryDto,
  PreBalanceDatosDto,
  UpdateFixedAssetDto,
  UpsertPreBalanceDatosDto,
} from './dto/pre-balance-datos.dto';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { GetAbility } from '../auth/decorators/get-ability.decorator';
import { TenantAbility } from '../auth/ability/ability.factory';
import {
  JwtPayload,
  MasterJwtPayload,
} from '../auth/interfaces/jwt-payload.interface';

@Controller('reports')
@ApiTags('Reportes')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('income-statement')
  @ApiOperation({
    summary: 'Estado de resultados mensual',
    description:
      'Devuelve la serie mensual del año consultado sobre el ledger financiero (devengo): ventas netas, IVA, COGS, gastos aceptados/rechazados, compras y crédito fiscal.',
  })
  @ApiQuery({
    name: 'year',
    required: false,
    description: 'Año calendario a consultar. Default: año actual.',
    example: 2026,
  })
  @ApiQuery({
    name: 'storeId',
    required: false,
    description: 'ID de la tienda para filtrar el estado de resultados.',
  })
  @ApiResponse({
    status: 200,
    description: 'Estado de resultados mensual.',
    type: IncomeStatementDto,
  })
  async incomeStatement(@Query() query: IncomeStatementQueryDto) {
    return this.reportsService.getIncomeStatement(query);
  }

  @Get('diario')
  @RequirePermission('reports:diario:read')
  @ApiOperation({
    summary: 'Diario contable del mes',
    description:
      'Devuelve los movimientos financieros del mes agrupados por categoría, con montos, IVA y crédito fiscal, más el detalle de cada movimiento con su documento origen y su estado de aprobación.',
  })
  @ApiQuery({
    name: 'mes',
    required: true,
    description: 'Mes a consultar en formato YYYY-MM.',
    example: '2026-11',
  })
  @ApiQuery({
    name: 'storeId',
    required: false,
    description: 'ID de la tienda para filtrar el Diario.',
  })
  @ApiQuery({
    name: 'categoria',
    required: false,
    description: 'Categoría para filtrar los movimientos del mes.',
  })
  @ApiResponse({
    status: 200,
    description: 'Diario contable del mes.',
    type: DiarioDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Sin permiso reports:diario:read o sin acceso a la tienda.',
  })
  async diario(
    @Query() query: DiarioQueryDto,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.getDiario(query, user, ability);
  }

  @Get('prebalance')
  @RequirePermission('reports:prebalance:read')
  @ApiOperation({
    summary: 'Pre-Balance anual',
    description:
      'Devuelve el Pre-Balance del año: Tab 1 (Pre-Balance de Gestión, 2 columnas), Tab 2 (Balance de Trabajo Estimado, 5 columnas), datos del período, activos fijos con depreciación y provisiones fiscales (PPM y Primera Categoría). Los montos salen en CLP enteros (regla de caja).',
  })
  @ApiQuery({
    name: 'anio',
    required: true,
    description: 'Año fiscal a consultar.',
    example: 2026,
  })
  @ApiQuery({
    name: 'storeId',
    required: false,
    description: 'ID de la tienda para filtrar el Pre-Balance.',
  })
  @ApiResponse({
    status: 200,
    description: 'Pre-Balance anual.',
    type: PreBalanceDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Sin permiso reports:prebalance:read o sin acceso a la tienda.',
  })
  async preBalance(
    @Query() query: PreBalanceQueryDto,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.getPreBalance(query, user, ability);
  }

  @Get('prebalance/datos')
  @RequirePermission('reports:prebalance:read')
  @ApiOperation({
    summary: 'Datos del período del Pre-Balance',
    description:
      'Devuelve los datos del período del año (Capital Social, Remanente IVA, Utilidades acumuladas, Clientes, Proveedores, Honorarios y Reservas). Si no hay datos guardados, devuelve los valores por defecto de la maqueta con guardado: false.',
  })
  @ApiQuery({
    name: 'anio',
    required: true,
    description: 'Año fiscal de los datos del período.',
    example: 2026,
  })
  @ApiQuery({
    name: 'storeId',
    required: false,
    description: 'ID de la tienda.',
  })
  @ApiResponse({
    status: 200,
    description: 'Datos del período del Pre-Balance.',
    type: PreBalanceDatosDto,
  })
  async datosPreBalance(
    @Query() query: PreBalanceQueryDto,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.getDatosPreBalance(query, user, ability);
  }

  @Put('prebalance/datos')
  @RequirePermission('reports:prebalance:write')
  @ApiOperation({
    summary: 'Guardar datos del período del Pre-Balance',
    description:
      'Crea o actualiza los datos del período del año para la tienda (o para el tenant si no se indica tienda; esto último solo lo puede hacer un administrador).',
  })
  @ApiResponse({
    status: 200,
    description: 'Datos del período guardados.',
    type: PreBalanceDatosDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Sin permiso reports:prebalance:write o sin acceso a la tienda.',
  })
  async upsertDatosPreBalance(
    @Body() dto: UpsertPreBalanceDatosDto,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.upsertDatosPreBalance(dto, user, ability);
  }

  @Get('prebalance/activos-fijos')
  @RequirePermission('reports:prebalance:read')
  @ApiOperation({
    summary: 'Listar activos fijos del Pre-Balance',
    description:
      'Devuelve los activos fijos con depreciación del año y valor libro (lineal).',
  })
  @ApiQuery({
    name: 'storeId',
    required: false,
    description: 'ID de la tienda para filtrar los activos fijos.',
  })
  @ApiResponse({
    status: 200,
    description: 'Activos fijos.',
    type: [FixedAssetDto],
  })
  async listActivosFijos(
    @Query() query: FixedAssetQueryDto,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.listActivosFijos(query, user, ability);
  }

  @Post('prebalance/activos-fijos')
  @RequirePermission('reports:prebalance:write')
  @ApiOperation({
    summary: 'Crear un activo fijo del Pre-Balance',
    description:
      'Crea un activo fijo con depreciación lineal para la tienda indicada.',
  })
  @ApiResponse({
    status: 201,
    description: 'Activo fijo creado.',
    type: FixedAssetDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Sin permiso reports:prebalance:write o sin acceso a la tienda.',
  })
  async createActivoFijo(
    @Body() dto: CreateFixedAssetDto,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.createActivoFijo(dto, user, ability);
  }

  @Patch('prebalance/activos-fijos/:id')
  @RequirePermission('reports:prebalance:write')
  @ApiOperation({
    summary: 'Actualizar un activo fijo del Pre-Balance',
    description:
      'Actualiza descripción, valor original, % de depreciación anual o vida útil del activo fijo.',
  })
  @ApiResponse({
    status: 200,
    description: 'Activo fijo actualizado.',
    type: FixedAssetDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Activo fijo no encontrado.',
  })
  async updateActivoFijo(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFixedAssetDto,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.updateActivoFijo(id, dto, user, ability);
  }

  @Delete('prebalance/activos-fijos/:id')
  @RequirePermission('reports:prebalance:write')
  @ApiOperation({
    summary: 'Eliminar un activo fijo del Pre-Balance',
    description: 'Elimina el activo fijo.',
  })
  @ApiResponse({
    status: 200,
    description: 'Activo fijo eliminado.',
  })
  @ApiResponse({
    status: 404,
    description: 'Activo fijo no encontrado.',
  })
  async deleteActivoFijo(
    @Param('id', ParseUUIDPipe) id: string,
    @GetUser() user: JwtPayload | MasterJwtPayload,
    @GetAbility() ability: TenantAbility,
  ) {
    return this.reportsService.deleteActivoFijo(id, user, ability);
  }

  @Get('sales')
  @ApiOperation({
    summary: 'Reporte de ventas',
    description:
      'Obtiene resumen de ventas agrupadas por tipo de pago y estado, resúmenes de periodo (hoy, ayer, mes) y listado de ventas dentro del rango. Fechas en ISO 8601.',
  })
  @ApiQuery({
    name: 'storeId',
    required: false,
    description: 'ID de la tienda para filtrar',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    description: 'Fecha desde (inclusive) ISO 8601',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    description: 'Fecha hasta (exclusive) ISO 8601',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Página (paginación) - default 1',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Tamaño de página - default 50',
  })
  @ApiResponse({
    status: 200,
    description: 'Reporte de ventas',
    type: SalesReportResponseDto,
  })
  async salesReport(@Query() query: ReportsSaleFilterDto) {
    return this.reportsService.getSalesReport(query);
  }
}
