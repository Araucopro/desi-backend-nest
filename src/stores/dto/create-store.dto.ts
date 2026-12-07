import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsEmail,
  IsEnum,
  IsBoolean,
  IsNumber,
  Min,
  Max,
  MaxLength,
  IsUrl,
} from 'class-validator';
import { StoreType } from '../entities/store.entity';
import { MarkupMayoristaPreset, TaxRegime } from '../store-pricing-tax-config';

export class CreateStoreDto {
  @ApiProperty({
    description: 'Comuna o sector de la tienda',
    example: 'Providencia',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly location!: string;

  @ApiProperty({
    description: 'Rol Único Tributario de la tienda',
    example: '76283592-1',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly rut!: string;

  @ApiProperty({
    description: 'Dirección física de la tienda',
    example: 'Av. Siempre Viva 742',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly address!: string;

  @ApiProperty({
    description: 'Número de teléfono de contacto',
    example: '+56912345678',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly phone!: string;

  @ApiProperty({
    description: 'Ciudad donde se encuentra la tienda',
    example: 'Santiago',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly city!: string;

  @ApiPropertyOptional({
    description: 'URL de la imagen de la tienda',
    example: 'https://ejemplo.com/tienda_img.jpg',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @IsUrl()
  @MaxLength(255)
  readonly storeImg?: string;

  @ApiProperty({
    description: 'Correo electrónico de contacto (debe ser único y requerido)',
    example: 'contacto@tienda.com',
  })
  @IsEmail()
  @IsNotEmpty()
  @MaxLength(255)
  readonly email!: string;

  @ApiProperty({
    description: 'Nombre de la tienda (debe ser único)',
    example: 'Tienda Principal',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  readonly name!: string;

  @ApiProperty({
    description: 'Tipo de tienda según el negocio',
    enum: StoreType,
    default: StoreType.THIRD_PARTY,
  })
  @IsEnum(StoreType)
  @IsNotEmpty()
  readonly type!: StoreType;

  @ApiPropertyOptional({
    description: 'Indica si es una tienda central (valor por defecto: false)',
    example: false,
    default: false,
    type: Boolean,
  })
  @IsOptional()
  @IsBoolean()
  readonly isCentralStore?: boolean;

  @ApiPropertyOptional({
    description:
      'Exige asociar un cliente registrado a toda venta emitida desde la tienda (valor por defecto: false)',
    example: false,
    default: false,
    type: Boolean,
  })
  @IsOptional()
  @IsBoolean()
  readonly requireClientForSale?: boolean;

  @ApiPropertyOptional({
    description:
      'Permite que las ventas dejen stock negativo en la tienda (valor por defecto: false)',
    example: false,
    default: false,
    type: Boolean,
  })
  @IsOptional()
  @IsBoolean()
  readonly allowNegativeStock?: boolean;

  @ApiPropertyOptional({
    description:
      'Tasa PPM (%) de la tienda para el Pre-Balance (sección "Mark-up, Impuestos & Reservas"). Sin valor guardado (null), el Pre-Balance usa el default 1,0%.',
    example: 1,
    minimum: 0,
    maximum: 10,
    nullable: true,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10)
  readonly ppmRate?: number | null;

  @ApiPropertyOptional({
    description:
      'Mark-up general del negocio (factor sobre costo neto; Precio Plaza = Costo Neto × factor, con IVA). Sin valor guardado (null) rige el default 2,2.',
    example: 2.2,
    minimum: 1,
    maximum: 20,
    nullable: true,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(20)
  readonly markupGeneral?: number | null;

  @ApiPropertyOptional({
    description:
      'Piso del mark-up mayorista (acepta < 1 para liquidar stock). Sin valor guardado (null) rige el default 1,2. Debe ser menor o igual que markupMayoristaMax efectivo.',
    example: 1.2,
    minimum: 0.1,
    maximum: 9.999,
    nullable: true,
  })
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(9.999)
  readonly markupMayoristaMin?: number | null;

  @ApiPropertyOptional({
    description:
      'Techo del mark-up mayorista. Sin valor guardado (null) rige el default 1,999. Debe ser mayor o igual que markupMayoristaMin efectivo.',
    example: 1.999,
    minimum: 0.1,
    maximum: 9.999,
    nullable: true,
  })
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(9.999)
  readonly markupMayoristaMax?: number | null;

  @ApiPropertyOptional({
    description:
      'Preset de rubro del mark-up mayorista. Sin valor guardado (null) rige supermercado.',
    enum: MarkupMayoristaPreset,
    example: MarkupMayoristaPreset.SUPERMERCADO,
    nullable: true,
  })
  @IsOptional()
  @IsEnum(MarkupMayoristaPreset)
  readonly markupMayoristaPreset?: MarkupMayoristaPreset | null;

  @ApiPropertyOptional({
    description:
      'Régimen tributario para la provisión de Primera Categoría. Sin valor guardado (null) rige pro_pyme_general.',
    enum: TaxRegime,
    example: TaxRegime.PRO_PYME_GENERAL,
    nullable: true,
  })
  @IsOptional()
  @IsEnum(TaxRegime)
  readonly taxRegime?: TaxRegime | null;

  @ApiPropertyOptional({
    description:
      'Override de la tasa de Primera Categoría (%) indicado por el contador. Null (o ausente al crear) = tasa sugerida por régimen/calendario: Pro Pyme General 12,5% 2025–2027, 15% 2028, 25% 2029+; Semi Integrado 27%; Pro Pyme Transparente 0%. Enviar null en un PATCH vuelve a la sugerida.',
    example: 12.5,
    minimum: 0,
    maximum: 40,
    nullable: true,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(40)
  readonly primeraCategoriaRate?: number | null;

  @ApiPropertyOptional({
    description: 'Giro comercial de la tienda para emisión de DTE',
    example: 'VENTA AL POR MENOR DE PRENDAS DE VESTIR',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly giro?: string;

  @ApiPropertyOptional({
    description: 'Código de actividad económica SII (Acteco)',
    example: '477100',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly acteco?: string;

  @ApiPropertyOptional({
    description: 'Código de sucursal entregado por el SII',
    example: '0',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  readonly cdgSIISucur?: string;

  @ApiPropertyOptional({
    description: 'Razón social del emisor (si difiere del nombre comercial)',
    example: 'COMERCIAL ARAUCO SPA',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  readonly businessName?: string;
}
