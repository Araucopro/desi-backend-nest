import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Datos del período del Pre-Balance (panel "Datos del período",
 * una vez por año fiscal). Todos los montos son CLP enteros.
 */
export class PreBalanceDatosDto {
  @ApiProperty({
    description: 'Año fiscal',
    example: 2026,
  })
  anio!: number;

  @ApiPropertyOptional({
    description: 'ID de la tienda. Nulo = datos del tenant (respaldo)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId?: string | null;

  @ApiProperty({
    description: 'Capital Social. Default de la maqueta: $12.000.000',
    example: 12000000,
  })
  capitalSocial!: number;

  @ApiProperty({
    description: 'Remanente IVA año anterior (crédito fiscal arrastrado)',
    example: 0,
  })
  remanenteIvaAnterior!: number;

  @ApiProperty({
    description: 'Utilidades acumuladas de períodos anteriores',
    example: 0,
  })
  utilidadesAcumuladas!: number;

  @ApiProperty({
    description: 'Clientes (Cuentas por Cobrar)',
    example: 0,
  })
  clientes!: number;

  @ApiProperty({
    description: 'Proveedores (Cuentas por Pagar)',
    example: 0,
  })
  proveedores!: number;

  @ApiProperty({
    description: 'Honorarios adicionales (contador, abogados u otros)',
    example: 0,
  })
  honorariosAdicionales!: number;

  @ApiProperty({
    description:
      'Reservas del Patrimonio (Tab 1): monto libre editable. No es la provisión fiscal.',
    example: 0,
  })
  reservas!: number;

  @ApiProperty({
    description:
      'True si estos datos están guardados en el back; false si son los valores por defecto de la maqueta.',
    example: false,
  })
  guardado!: boolean;
}

export class UpsertPreBalanceDatosDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  @ApiProperty({
    description: 'Año fiscal de los datos del período',
    example: 2026,
  })
  anio!: number;

  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    description:
      'ID de la tienda. Sin tienda = datos del tenant (respaldo para todas las tiendas).',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    description: 'Capital Social (default de la maqueta: $12.000.000)',
    example: 12000000,
  })
  capitalSocial?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    description: 'Remanente IVA año anterior',
    example: 0,
  })
  remanenteIvaAnterior?: number;

  @IsOptional()
  @IsNumber()
  @ApiPropertyOptional({
    description:
      'Utilidades acumuladas de períodos anteriores (puede ser negativo si hubo pérdidas acumuladas)',
    example: 0,
  })
  utilidadesAcumuladas?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    description: 'Clientes (Cuentas por Cobrar)',
    example: 0,
  })
  clientes?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    description: 'Proveedores (Cuentas por Pagar)',
    example: 0,
  })
  proveedores?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    description: 'Honorarios adicionales',
    example: 0,
  })
  honorariosAdicionales?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    description: 'Reservas del Patrimonio (Tab 1). No es la provisión fiscal.',
    example: 0,
  })
  reservas?: number;
}

export class FixedAssetDto {
  @ApiProperty({
    description: 'ID del activo fijo',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  id!: string;

  @ApiProperty({
    description: 'ID de la tienda a la que pertenece el activo',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId!: string;

  @ApiProperty({
    description: 'Descripción del activo fijo',
    example: 'Estanterías y exhibidores',
  })
  descripcion!: string;

  @ApiProperty({
    description: 'Valor original del activo',
    example: 3200000,
  })
  valorOriginal!: number;

  @ApiProperty({
    description: '% de depreciación anual',
    example: 20,
  })
  depAnual!: number;

  @ApiProperty({
    description: 'Depreciación del año (lineal, regla de caja)',
    example: 640000,
  })
  depAnio!: number;

  @ApiProperty({
    description: 'Valor libro = máx(0, valor original − dep. año)',
    example: 2560000,
  })
  valorLibro!: number;

  @ApiPropertyOptional({
    description: 'Vida útil en meses (modelo del Tab 1 de la maqueta)',
    example: 60,
  })
  vidaUtilMeses?: number | null;
}

export class CreateFixedAssetDto {
  @IsUUID()
  @ApiProperty({
    description: 'ID de la tienda a la que pertenece el activo',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId!: string;

  @IsString()
  @MaxLength(255)
  @ApiProperty({
    description: 'Descripción del activo fijo',
    example: 'Estanterías y exhibidores',
  })
  descripcion!: string;

  @IsNumber()
  @Min(0)
  @ApiProperty({
    description: 'Valor original del activo (CLP)',
    example: 3200000,
  })
  valorOriginal!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  @ApiProperty({
    description:
      '% de depreciación anual (la maqueta sugiere 20 por defecto y 33 para 3 años)',
    example: 20,
  })
  depAnual!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @ApiPropertyOptional({
    description: 'Vida útil en meses (modelo del Tab 1 de la maqueta)',
    example: 60,
  })
  vidaUtilMeses?: number;
}

export class UpdateFixedAssetDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @ApiPropertyOptional({
    description: 'Descripción del activo fijo',
    example: 'Estanterías y exhibidores',
  })
  descripcion?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @ApiPropertyOptional({
    description: 'Valor original del activo (CLP)',
    example: 3200000,
  })
  valorOriginal?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  @ApiPropertyOptional({
    description: '% de depreciación anual',
    example: 20,
  })
  depAnual?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @ApiPropertyOptional({
    description: 'Vida útil en meses (modelo del Tab 1 de la maqueta)',
    example: 60,
  })
  vidaUtilMeses?: number;
}

export class FixedAssetQueryDto {
  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    description: 'ID de la tienda para filtrar los activos fijos',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId?: string;
}
