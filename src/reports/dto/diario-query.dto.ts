import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
} from 'class-validator';
import { FinancialMovementCategory } from '../../financial-movements/entities/financial-movement.entity';

export class DiarioQueryDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'El mes debe tener el formato YYYY-MM',
  })
  @ApiProperty({
    description: 'Mes a consultar en formato YYYY-MM',
    example: '2026-11',
  })
  mes!: string;

  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    description: 'ID de la tienda para filtrar el Diario',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId?: string;

  @IsOptional()
  @IsEnum(FinancialMovementCategory)
  @ApiPropertyOptional({
    description: 'Categoría para filtrar los movimientos del mes',
    enum: FinancialMovementCategory,
    example: FinancialMovementCategory.GASTO_ADMINISTRATIVO,
  })
  categoria?: FinancialMovementCategory;
}
