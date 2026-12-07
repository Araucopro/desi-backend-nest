import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { ApiProperty } from '@nestjs/swagger';
import { ColumnNumericTransformer } from '../../common/transformers/numeric.transformer';
import { UserStore } from '../../relations/userstores/entities/userstore.entity';
import { Expense } from '../../expenses/entities/expense.entity';
import { StoreMonthlyTarget } from '../../store-monthly-targets/entities/store-monthly-target.entity';
import { MarkupMayoristaPreset, TaxRegime } from '../store-pricing-tax-config';

export { MarkupMayoristaPreset, TaxRegime };

export enum StoreType {
  CENTRAL = 'central',
  FRANCHISE = 'franchise',
  CONSIGNMENT = 'consignment',
  THIRD_PARTY = 'third_party',
}

@Entity({ name: 'Store' })
export class Store {
  @PrimaryGeneratedColumn('uuid', {
    name: 'storeID',
  })
  storeID!: string;

  @Column({ type: 'uuid' })
  tenantID!: string;

  @Column({ type: 'varchar', length: 255 })
  location!: string;

  @Column({ type: 'varchar', length: 255 })
  rut!: string;

  @Column({ type: 'varchar', length: 255 })
  address!: string;

  @Column({ type: 'varchar', length: 255 })
  phone!: string;

  @Column({ type: 'varchar', length: 255 })
  city!: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  storeImg!: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    unique: true,
  })
  email!: string;

  @Column({
    type: 'varchar',
    length: 255,
    unique: true,
  })
  name!: string;

  @Column({
    type: 'enum',
    enum: StoreType,
  })
  type!: StoreType;

  @Column({
    type: 'boolean',
    default: false,
  })
  isCentralStore!: boolean;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  giro?: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  acteco?: string | null;

  @Column({
    type: 'varchar',
    length: 64,
    nullable: true,
  })
  cdgSIISucur?: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  businessName?: string | null;

  @Column({
    type: 'text',
    nullable: true,
    select: false,
    name: 'openfacturaKeyEncrypted',
  })
  openfacturaKeyEncrypted?: string | null;

  @Column({
    type: 'boolean',
    default: false,
    name: 'hasOpenfacturaKey',
  })
  hasOpenfacturaKey!: boolean;

  @Column({
    type: 'boolean',
    default: false,
    name: 'requireClientForSale',
  })
  requireClientForSale!: boolean;

  @Column({
    type: 'boolean',
    default: false,
    name: 'allowNegativeStock',
  })
  allowNegativeStock!: boolean;

  /**
   * Tasa PPM (%) guardada en configuración (sección "Mark-up, Impuestos
   * & Reservas"). Sin valor guardado (null), el Pre-Balance usa el
   * default 1,0%. Rango 0–10, paso 0,1. Se edita con PATCH /stores/:id.
   */
  @ApiProperty({
    description:
      'Tasa PPM (%) de la tienda para el Pre-Balance (default 1,0% si no hay una guardada)',
    example: 1,
    nullable: true,
  })
  @Column('decimal', {
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
    name: 'ppmRate',
  })
  ppmRate!: number | null;

  /**
   * Mark-up general del negocio (factor sobre costo neto; Precio Plaza =
   * Costo Neto × factor, con IVA). Sin valor guardado (null) rige el
   * default 2,200x. Ver store-pricing-tax-config.ts.
   */
  @ApiProperty({
    description:
      'Mark-up general (factor sobre costo neto). Default 2,2 si no hay uno guardado',
    example: 2.2,
    nullable: true,
  })
  @Column('decimal', {
    precision: 6,
    scale: 3,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
    name: 'markupGeneral',
  })
  markupGeneral!: number | null;

  /**
   * Piso del mark-up mayorista. Sin valor guardado (null) rige el default
   * 1,200x (preset supermercado).
   */
  @ApiProperty({
    description:
      'Piso del mark-up mayorista. Default 1,2 si no hay uno guardado',
    example: 1.2,
    nullable: true,
  })
  @Column('decimal', {
    precision: 6,
    scale: 3,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
    name: 'markupMayoristaMin',
  })
  markupMayoristaMin!: number | null;

  /**
   * Techo del mark-up mayorista. Sin valor guardado (null) rige el default
   * 1,999x (preset supermercado).
   */
  @ApiProperty({
    description:
      'Techo del mark-up mayorista. Default 1,999 si no hay uno guardado',
    example: 1.999,
    nullable: true,
  })
  @Column('decimal', {
    precision: 6,
    scale: 3,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
    name: 'markupMayoristaMax',
  })
  markupMayoristaMax!: number | null;

  /**
   * Preset de rubro del mark-up mayorista. Sin valor guardado (null) rige
   * 'supermercado'.
   */
  @ApiProperty({
    description:
      'Preset de rubro del mark-up mayorista. Default supermercado si no hay uno guardado',
    enum: MarkupMayoristaPreset,
    example: MarkupMayoristaPreset.SUPERMERCADO,
    nullable: true,
  })
  @Column({
    type: 'varchar',
    length: 32,
    nullable: true,
    name: 'markupMayoristaPreset',
  })
  markupMayoristaPreset!: MarkupMayoristaPreset | null;

  /**
   * Régimen tributario para la provisión de Primera Categoría. Sin valor
   * guardado (null) rige 'pro_pyme_general'.
   */
  @ApiProperty({
    description:
      'Régimen tributario (Primera Categoría). Default pro_pyme_general si no hay uno guardado',
    enum: TaxRegime,
    example: TaxRegime.PRO_PYME_GENERAL,
    nullable: true,
  })
  @Column({
    type: 'varchar',
    length: 32,
    nullable: true,
    name: 'taxRegime',
  })
  taxRegime!: TaxRegime | null;

  /**
   * Override de la tasa de Primera Categoría (%) indicado por el contador.
   * Sin valor guardado (null) rige la sugerida por régimen/calendario:
   * Pro Pyme General 12,5% 2025–2027, 15% 2028, 25% 2029+; Semi Integrado
   * 27%; Pro Pyme Transparente 0%. Guardar null vuelve a la sugerida.
   */
  @ApiProperty({
    description:
      'Override de la tasa de Primera Categoría (%). Null = tasa sugerida por régimen/calendario',
    example: 12.5,
    nullable: true,
  })
  @Column('decimal', {
    precision: 5,
    scale: 2,
    nullable: true,
    transformer: new ColumnNumericTransformer(),
    name: 'primeraCategoriaRate',
  })
  primeraCategoriaRate!: number | null;

  @OneToMany('UserStore', 'store')
  userStores!: UserStore[];

  @OneToMany('Expense', 'store')
  expenses!: Expense[];

  @OneToMany('StoreMonthlyTarget', 'store')
  monthlyTargets!: StoreMonthlyTarget[];

  @CreateDateColumn({ type: 'timestamp with time zone', name: 'createdAt' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone', name: 'updatedAt' })
  updatedAt!: Date;
}
