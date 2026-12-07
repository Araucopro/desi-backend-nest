import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FixedAssetDto, PreBalanceDatosDto } from './pre-balance-datos.dto';

export class PreBalanceFilaDto {
  @ApiProperty({
    description: 'Nombre de la fila (cuenta)',
    example: 'Mercadería',
  })
  concepto!: string;

  @ApiProperty({
    description: 'Monto en CLP enteros (regla de caja, sin centavos)',
    example: 1250000,
  })
  monto!: number;
}

export class PreBalanceTab1ActivosDto {
  @ApiProperty({
    description: 'Activo corriente: inventario a costo (automático)',
    example: 5400000,
  })
  inventario!: number;

  @ApiProperty({
    description:
      'Otros activos corrientes manuales (aún no se guardan en esta versión)',
    example: 0,
  })
  otros!: number;

  @ApiProperty({
    description: 'Total activo corriente',
    example: 5400000,
  })
  totalCorriente!: number;

  @ApiProperty({
    description: 'Activo no corriente: activos fijos a valor libro',
    example: 4740000,
  })
  activosFijos!: number;

  @ApiProperty({
    description: 'Total activo no corriente',
    example: 4740000,
  })
  totalNoCorriente!: number;

  @ApiProperty({
    description: 'Intangibles (aún no se guardan en esta versión)',
    example: 0,
  })
  intangibles!: number;

  @ApiProperty({
    description: 'Total activos',
    example: 10140000,
  })
  total!: number;
}

export class PreBalanceTab1PasivosDto {
  @ApiProperty({
    description: 'Cuentas por pagar (dato del período: Proveedores)',
    example: 800000,
  })
  cuentasPorPagar!: number;

  @ApiProperty({
    description:
      'Créditos bancarios: cuotas que vencen en ≤12 meses (aún no existe la entidad de créditos)',
    example: 0,
  })
  creditosCortoPlazo!: number;

  @ApiProperty({
    description: 'Total pasivo corriente',
    example: 800000,
  })
  totalCorriente!: number;

  @ApiProperty({
    description:
      'Créditos bancarios: cuotas que vencen en >12 meses (aún no existe la entidad de créditos)',
    example: 0,
  })
  creditosLargoPlazo!: number;

  @ApiProperty({
    description: 'Total pasivo no corriente',
    example: 0,
  })
  totalNoCorriente!: number;

  @ApiProperty({
    description: 'Total pasivos',
    example: 800000,
  })
  total!: number;
}

export class PreBalanceTab1PatrimonioDto {
  @ApiProperty({
    description:
      'Utilidades retenidas = utilidades acumuladas ant. + utilidad del ejercicio',
    example: 1500000,
  })
  utilidadesRetenidas!: number;

  @ApiProperty({
    description:
      'Reservas del Patrimonio (monto libre editable). No es la provisión fiscal.',
    example: 0,
  })
  reservas!: number;

  @ApiProperty({
    description:
      'Capital Social derivado (Total Activos − Pasivos − Utilidades), como en la maqueta',
    example: 7840000,
  })
  capitalSocial!: number;

  @ApiProperty({
    description: 'Total patrimonio neto',
    example: 9340000,
  })
  total!: number;
}

export class PreBalanceTab1Dto {
  @ApiProperty({ type: PreBalanceTab1ActivosDto })
  activos!: PreBalanceTab1ActivosDto;

  @ApiProperty({ type: PreBalanceTab1PasivosDto })
  pasivos!: PreBalanceTab1PasivosDto;

  @ApiProperty({ type: PreBalanceTab1PatrimonioDto })
  patrimonio!: PreBalanceTab1PatrimonioDto;

  @ApiProperty({
    description: 'Descuadre = Activos − (Pasivos + Patrimonio)',
    example: 0,
  })
  descuadre!: number;

  @ApiProperty({
    description:
      'True si |descuadre| < $100 (tolerancia de la maqueta). El Capital Social se deriva, así que el Tab 1 siempre cuadra.',
    example: true,
  })
  cuadrado!: boolean;
}

export class PreBalanceTab2TotalesDto {
  @ApiProperty({ description: 'Total columna Inventario Activo', example: 0 })
  activo!: number;

  @ApiProperty({ description: 'Total columna Inventario Pasivo', example: 0 })
  pasivo!: number;

  @ApiProperty({ description: 'Total columna Resultado Pérdida', example: 0 })
  perdida!: number;

  @ApiProperty({ description: 'Total columna Resultado Ganancia', example: 0 })
  ganancia!: number;

  @ApiProperty({
    description: 'Utilidad/Pérdida del ejercicio = Ganancia − Pérdida',
    example: 0,
  })
  utilidadEjercicio!: number;

  @ApiProperty({
    description:
      'Gastos rechazados del año (no deducibles): no entran en la Pérdida, se informan aparte',
    example: 0,
  })
  gastosRechazados!: number;
}

export class PreBalanceTab2SumasDto {
  @ApiProperty({
    description: 'Suma izquierda: Activo + Pérdida',
    example: 0,
  })
  izquierda!: number;

  @ApiProperty({
    description: 'Suma derecha: Pasivo + Ganancia',
    example: 0,
  })
  derecha!: number;
}

export class PreBalanceTab2Dto {
  @ApiProperty({
    type: [PreBalanceFilaDto],
    description:
      'Filas ACTIVO: Caja, Clientes, Mercadería, PPM estimado, Remanente crédito fiscal IVA y un fila por activo fijo a valor libro.',
  })
  activo!: PreBalanceFilaDto[];

  @ApiProperty({
    type: [PreBalanceFilaDto],
    description:
      'Filas PASIVO Y PATRIMONIO: Proveedores, Créditos bancarios, Obligaciones previsionales, Capital Social, Utilidades acumuladas.',
  })
  pasivo!: PreBalanceFilaDto[];

  @ApiProperty({
    type: [PreBalanceFilaDto],
    description:
      'Filas RESULTADO PÉRDIDA: CMV, gastos operacionales, gastos administrativos, gastos financieros y Honorarios (manual). Se omiten las filas en cero; los reversos conservan su signo negativo.',
  })
  perdida!: PreBalanceFilaDto[];

  @ApiProperty({
    type: [PreBalanceFilaDto],
    description: 'Filas RESULTADO GANANCIA: Ventas (brutas).',
  })
  ganancia!: PreBalanceFilaDto[];

  @ApiProperty({ type: PreBalanceTab2TotalesDto })
  totales!: PreBalanceTab2TotalesDto;

  @ApiProperty({
    type: PreBalanceTab2SumasDto,
    description: 'Fila SUMAS IGUALES del Balance de Trabajo.',
  })
  sumasIguales!: PreBalanceTab2SumasDto;

  @ApiProperty({
    description: 'Descuadre = Activo − Pasivo',
    example: 0,
  })
  descuadre!: number;

  @ApiProperty({
    description:
      'True si |Activo − Pasivo| < $500 (tolerancia de la maqueta). En datos reales suele haber descuadre: es normal en una estimación.',
    example: true,
  })
  cuadrado!: boolean;
}

export class PreBalancePpmTiendaDto {
  @ApiProperty({
    description: 'ID de la tienda',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId!: string;

  @ApiProperty({
    description:
      'Tasa PPM de la tienda guardada en configuración; 1,0 si no hay una guardada',
    example: 1,
  })
  ppmPorcentaje!: number;

  @ApiProperty({
    description: 'Ventas brutas del año de la tienda (neto, sin IVA)',
    example: 50000000,
  })
  ventasBrutas!: number;

  @ApiProperty({
    description: 'PPM estimado de la tienda = ventas brutas × tasa',
    example: 500000,
  })
  ppmEstimado!: number;
}

export class PreBalancePrimeraCategoriaTiendaDto {
  @ApiProperty({
    description: 'ID de la tienda',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId!: string;

  @ApiProperty({
    description:
      'Tasa de Primera Categoría efectiva de la tienda: el override guardado en configuración si existe; si no, la sugerida por régimen (Pro Pyme General según calendario 12,5% 2025–2027, 15% 2028, 25% 2029+; Semi Integrado 27%; Pro Pyme Transparente 0%)',
    example: 12.5,
  })
  tasa!: number;

  @ApiProperty({
    description:
      'Base de la tienda: utilidad neta del ejercicio (si hay pérdida, la base es 0)',
    example: 8000000,
  })
  base!: number;

  @ApiProperty({
    description: 'Provisión de la tienda = base × tasa',
    example: 1000000,
  })
  provision!: number;
}

export class PreBalancePrimeraCategoriaDto {
  @ApiProperty({
    description:
      'Tasa de Primera Categoría aplicada cuando hay una sola tienda en el alcance (o todas comparten tasa); null si hay varias tiendas con tasas distintas (ver porTienda). Sin override guardado: Pro Pyme General según calendario (12,5% 2025–2027, 15% 2028, 25% 2029+, Ley 21.755), Semi Integrado 27%, Pro Pyme Transparente 0%.',
    example: 12.5,
    nullable: true,
  })
  tasa!: number | null;

  @ApiProperty({
    description:
      'Base: utilidad neta del ejercicio (si hay pérdida, la base es 0; con varias tiendas, suma de bases por tienda)',
    example: 8000000,
  })
  base!: number;

  @ApiProperty({
    description: 'Provisión total = suma de provisiones por tienda',
    example: 1000000,
  })
  provision!: number;

  @ApiProperty({
    type: [PreBalancePrimeraCategoriaTiendaDto],
    description:
      'Provisión de Primera Categoría por tienda, con su tasa efectiva guardada en configuración.',
  })
  porTienda!: PreBalancePrimeraCategoriaTiendaDto[];
}

export class PreBalanceFiscalDto {
  @ApiProperty({
    description:
      'Tasa PPM aplicada cuando hay una sola tienda en el alcance; null si hay varias tiendas con tasas distintas (ver ppmPorTienda)',
    example: 1,
    nullable: true,
  })
  ppmPorcentaje!: number | null;

  @ApiProperty({
    type: [PreBalancePpmTiendaDto],
    description: 'PPM estimado por tienda, con su tasa guardada.',
  })
  ppmPorTienda!: PreBalancePpmTiendaDto[];

  @ApiProperty({
    description: 'PPM estimado total del año (suma por tienda)',
    example: 500000,
  })
  ppmEstimado!: number;

  @ApiProperty({ type: PreBalancePrimeraCategoriaDto })
  primeraCategoria!: PreBalancePrimeraCategoriaDto;

  @ApiProperty({
    description: 'IVA fijo (19%)',
    example: 19,
  })
  ivaPorcentaje!: number;
}

export class PreBalanceDto {
  @ApiProperty({
    description: 'Año fiscal consultado',
    example: 2026,
  })
  anio!: number;

  @ApiPropertyOptional({
    description: 'ID de la tienda filtrada, si aplica',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId?: string;

  @ApiProperty({
    type: PreBalanceDatosDto,
    description:
      'Datos del período efectivos (guardados o valores por defecto).',
  })
  datos!: PreBalanceDatosDto;

  @ApiProperty({
    type: [FixedAssetDto],
    description: 'Activos fijos con depreciación del año y valor libro.',
  })
  activosFijos!: FixedAssetDto[];

  @ApiProperty({
    type: PreBalanceTab1Dto,
    description: 'Tab 1: Pre-Balance de Gestión (2 columnas).',
  })
  tab1!: PreBalanceTab1Dto;

  @ApiProperty({
    type: PreBalanceTab2Dto,
    description:
      'Tab 2: Balance de Trabajo Estimado (5 columnas: Cuenta, Inventario Activo, Inventario Pasivo, Resultado Pérdida, Resultado Ganancia).',
  })
  tab2!: PreBalanceTab2Dto;

  @ApiProperty({
    type: PreBalanceFiscalDto,
    description: 'Provisiones fiscales: PPM y Primera Categoría.',
  })
  fiscal!: PreBalanceFiscalDto;

  @ApiProperty({
    type: [String],
    description:
      'Advertencias: qué parte del balance es estimada o aún no tiene datos en el back.',
  })
  advertencias!: string[];
}
