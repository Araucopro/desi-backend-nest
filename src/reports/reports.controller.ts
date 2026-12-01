import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { IncomeStatementQueryDto } from './dto/income-statement-query.dto';
import { IncomeStatementDto } from './dto/income-statement.dto';
import { ReportsSaleFilterDto } from './dto/report-salesFilter.dto';
import { SalesReportResponseDto } from './dto/sales-report.dto';
import { DiarioQueryDto } from './dto/diario-query.dto';
import { DiarioDto } from './dto/diario.dto';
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
