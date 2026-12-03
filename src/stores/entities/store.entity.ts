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
