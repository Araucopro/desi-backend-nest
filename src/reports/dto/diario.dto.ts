import { ApiProperty } from '@nestjs/swagger';
import {
  FinancialMovementCategory,
  FinancialMovementDirection,
  FinancialMovementSourceType,
} from '../../financial-movements/entities/financial-movement.entity';

export class DiarioResumenCategoriaDto {
  @ApiProperty({
    description: 'Categoría contable del movimiento',
    enum: FinancialMovementCategory,
    example: FinancialMovementCategory.GASTO_ADMINISTRATIVO,
  })
  categoria!: FinancialMovementCategory;

  @ApiProperty({
    description: 'Cantidad de movimientos de la categoría en el mes',
    example: 12,
  })
  cantidadMovimientos!: number;

  @ApiProperty({
    description: 'Monto neto total de la categoría (sin IVA)',
    example: 125000,
  })
  total!: number;

  @ApiProperty({
    description: 'IVA total de la categoría',
    example: 23750,
  })
  totalIva!: number;

  @ApiProperty({
    description: 'IVA con derecho a crédito fiscal de la categoría',
    example: 7980,
  })
  creditoFiscal!: number;

  @ApiProperty({
    description: 'Monto aceptado para efectos tributarios (Art. 31 LIR)',
    example: 120000,
  })
  aceptado!: number;

  @ApiProperty({
    description: 'Monto rechazado (no deducible)',
    example: 5000,
  })
  rechazado!: number;
}

export class DiarioTotalesDto {
  @ApiProperty({
    description: 'Total de ingresos del mes',
    example: 500000,
  })
  ingresos!: number;

  @ApiProperty({
    description: 'Total de egresos del mes',
    example: 320000,
  })
  egresos!: number;

  @ApiProperty({
    description: 'Resultado del mes: ingresos - egresos',
    example: 180000,
  })
  neto!: number;

  @ApiProperty({
    description: 'IVA total del mes (suma del IVA de todos los movimientos)',
    example: 45000,
  })
  totalIva!: number;

  @ApiProperty({
    description: 'IVA con derecho a crédito fiscal del mes',
    example: 38000,
  })
  creditoFiscal!: number;
}

export class DiarioMovimientoDto {
  @ApiProperty({
    description: 'ID del movimiento financiero',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  id!: string;

  @ApiProperty({
    description: 'Fecha contable del movimiento (YYYY-MM-DD)',
    example: '2026-11-05',
  })
  fecha!: string;

  @ApiProperty({
    description: 'Dirección del movimiento',
    enum: FinancialMovementDirection,
    example: FinancialMovementDirection.EGRESO,
  })
  direccion!: FinancialMovementDirection;

  @ApiProperty({
    description: 'Categoría contable',
    enum: FinancialMovementCategory,
    example: FinancialMovementCategory.GASTO_ADMINISTRATIVO,
  })
  categoria!: FinancialMovementCategory;

  @ApiProperty({
    description: 'Monto neto (sin IVA)',
    example: 10000,
  })
  monto!: number;

  @ApiProperty({
    description: 'IVA del movimiento',
    example: 1900,
  })
  iva!: number;

  @ApiProperty({
    description: 'IVA con derecho a crédito fiscal',
    example: true,
  })
  creditoFiscal!: boolean;

  @ApiProperty({
    description: 'Aceptado para efectos tributarios (Art. 31 LIR)',
    example: true,
  })
  aceptadoParaImpuestos!: boolean;

  @ApiProperty({
    description: 'Origen del movimiento',
    enum: FinancialMovementSourceType,
    example: FinancialMovementSourceType.EXPENSE,
  })
  origen!: FinancialMovementSourceType;

  @ApiProperty({
    description: 'ID del documento origen',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  origenId!: string;

  @ApiProperty({
    description:
      'Detalle legible del origen (nombre del gasto, folio del DTE, etc.)',
    example: 'Servicios de limpieza',
  })
  origenDetalle!: string;

  @ApiProperty({
    description: 'ID del gasto origen, solo para movimientos de gastos',
    required: false,
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  gastoId?: string;

  @ApiProperty({
    description:
      'Si el gasto origen está aprobado en el Diario, solo para movimientos de gastos',
    required: false,
    example: false,
  })
  gastoAprobado?: boolean;
}

export class DiarioDto {
  @ApiProperty({
    description: 'Mes consultado (YYYY-MM)',
    example: '2026-11',
  })
  mes!: string;

  @ApiProperty({
    description: 'ID de la tienda filtrada, si aplica',
    required: false,
    example: 'store-uuid',
  })
  storeId?: string;

  @ApiProperty({
    type: [DiarioResumenCategoriaDto],
    description: 'Resumen del mes agrupado por categoría',
  })
  resumen!: DiarioResumenCategoriaDto[];

  @ApiProperty({
    type: DiarioTotalesDto,
    description: 'Totales del mes',
  })
  totales!: DiarioTotalesDto;

  @ApiProperty({
    description:
      'Cantidad de movimientos de gastos pendientes de aprobación en el mes',
    example: 3,
  })
  pendientesAprobacion!: number;

  @ApiProperty({
    type: [DiarioMovimientoDto],
    description: 'Movimientos del mes, del más reciente al más antiguo',
  })
  movimientos!: DiarioMovimientoDto[];
}
