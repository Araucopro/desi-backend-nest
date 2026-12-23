import {
  ValidateIf,
  IsArray,
  ArrayNotEmpty,
  ArrayUnique,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  IsDateString,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  DiscountType,
  DiscountScope,
  OfferTargetScope,
  OfferSalesChannel,
} from '../entities/special-offer.entity';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateSpecialOfferBundleItemDto {
  @ApiProperty({
    description:
      'ID del StoreProduct (variación/tienda) requerido en el bundle',
  })
  @IsUUID()
  storeProductID!: string;

  @ApiPropertyOptional({
    description:
      'ID del producto derivado del StoreProduct (legacy/lectura; no se envía al crear bundles nuevos)',
  })
  @IsOptional()
  @IsUUID()
  productID?: string;

  @ApiPropertyOptional({
    description: 'Cantidad requerida de este producto en cada set',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  requiredQuantity?: number;
}

export class CreateSpecialOfferDto {
  @ApiPropertyOptional({
    enum: OfferSalesChannel,
    isArray: true,
    description:
      'Canales de venta habilitados. Omitido conserva ambos canales para compatibilidad.',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsEnum(OfferSalesChannel, { each: true })
  salesChannels?: OfferSalesChannel[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'Sucursales del tenant donde aplica. Debe incluir storeID. VARIATION y BUNDLE admiten solo su tienda de origen. Omitido conserva la tienda original.',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  storeIDs?: string[];

  @ApiPropertyOptional({
    description:
      'ID del producto en la tienda (StoreProduct). Obligatorio para targetScope VARIATION.',
  })
  @IsOptional()
  @IsUUID()
  storeProductID?: string;

  @ApiPropertyOptional({
    description:
      'Alcance de la oferta. Default VARIATION para compatibilidad con ofertas legacy.',
    enum: OfferTargetScope,
    default: OfferTargetScope.VARIATION,
  })
  @IsOptional()
  @IsEnum(OfferTargetScope)
  targetScope?: OfferTargetScope;

  @ApiPropertyOptional({
    description:
      'Tienda en la que aplica la oferta. Requerido para alcances nuevos (STORE, PRODUCT, CATEGORY, BRAND, MODEL) y para discountType BUNDLE.',
  })
  @IsOptional()
  @IsUUID()
  storeID?: string;

  @ApiPropertyOptional({
    description: 'Productos seleccionados para alcance PRODUCT (uno o varios).',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  productIDs?: string[];

  @ApiPropertyOptional({
    description: 'Categoría para alcance CATEGORY.',
  })
  @IsOptional()
  @IsUUID()
  categoryID?: string;

  @ApiPropertyOptional({
    description: 'Incluir subcategorías en alcance CATEGORY. Default true.',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  includeSubcategories?: boolean;

  @ApiPropertyOptional({
    description: 'Marca exacta para alcance BRAND.',
  })
  @IsOptional()
  @IsString()
  brand?: string;

  @ApiPropertyOptional({
    description: 'Modelo para alcance MODEL. Se compara con Product.name.',
  })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({
    description:
      'Cantidad que se debe comprar para BUY_X_GET_Y (ej: 2 para 2x1).',
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  buyQuantity?: number;

  @ApiPropertyOptional({
    description: 'Cantidad que se paga en BUY_X_GET_Y (ej: 1 para 2x1).',
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  payQuantity?: number;

  @ApiPropertyOptional({
    description:
      'Prioridad de apilamiento. Menor valor se aplica primero. Default 0.',
    default: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  priority?: number;

  @ApiPropertyOptional({
    description:
      'Items del bundle para discountType BUNDLE (mínimo 2 StoreProducts distintos; storeProductID obligatorio por ítem).',
    type: [CreateSpecialOfferBundleItemDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateSpecialOfferBundleItemDto)
  bundleItems?: CreateSpecialOfferBundleItemDto[];

  @ApiProperty({
    description: 'Descripción o motivo de la oferta',
    required: false,
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    enum: DiscountType,
    description:
      'Tipo de descuento: PERCENTAGE, FIXED_AMOUNT, FIXED_PRICE, BUY_X_GET_Y, SECOND_UNIT_PERCENTAGE, BUNDLE. SECOND_UNIT_PERCENTAGE descuenta value% de las unidades más baratas: una por cada par participante.',
  })
  @IsEnum(DiscountType)
  discountType: DiscountType;

  @ApiProperty({
    description:
      'Valor numérico del descuento o precio final. Para SECOND_UNIT_PERCENTAGE es el porcentaje configurable, mayor que 0 y hasta 100, con hasta 2 decimales (ej: 80).',
    example: 80,
  })
  @IsNumber()
  value: number;

  @ApiProperty({
    description:
      'Ámbito del descuento: UNIT (por unidad) o TOTAL (sobre el total)',
    enum: DiscountScope,
    required: false,
  })
  @IsOptional()
  @IsEnum(DiscountScope)
  scope?: DiscountScope;

  @ApiProperty({
    description: 'Impide combinar descuentos en los productos participantes. Las ofertas exclusivas de precio para todo el inventario se aplican al final, solo a productos sin otro descuento.',
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  exclusive?: boolean;

  @ApiPropertyOptional({
    description:
      'Permite que esta oferta deje líneas bajo el margen mínimo (por ejemplo, unidades gratis en BUNDLE). Default false.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  allowBelowMargin?: boolean;

  @ApiProperty({
    description: 'Fecha de inicio de la oferta',
    example: '2024-01-01T00:00:00Z',
  })
  @IsDateString()
  startDate: string;

  @ApiProperty({
    description: 'Fecha de término de la oferta (opcional)',
    required: false,
  })
  @IsOptional()
  @IsDateString()
  endDate?: string;

  @ApiProperty({
    description: 'Si la oferta está activa o no',
    default: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
