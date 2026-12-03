import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class PreBalanceQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  @ApiPropertyOptional({
    description: 'Año fiscal del Pre-Balance (obligatorio)',
    example: 2026,
  })
  anio!: number;

  @IsOptional()
  @IsUUID()
  @ApiPropertyOptional({
    description: 'ID de la tienda para filtrar el Pre-Balance',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  storeId?: string;
}
