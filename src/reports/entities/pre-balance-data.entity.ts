import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ColumnNumericTransformer } from '../../common/transformers/numeric.transformer';

/**
 * Datos del período del Pre-Balance, ingresados una vez por año fiscal
 * (panel colapsable "Datos del período" de la maqueta).
 *
 * Una fila por (tenant, año, tienda). `storeID` nulo = fila del tenant,
 * que se usa como respaldo cuando se consulta el Pre-Balance sin filtrar
 * por tienda o cuando la tienda no tiene su propia fila.
 *
 * La unicidad (tenant, año, tienda) vive en la migración
 * `1795803000000-CreatePreBalanceTables` (índice único con
 * COALESCE para el storeID nulo); no se declara aquí porque TypeORM
 * no expresa ese índice parcial.
 */
@Entity({ name: 'PreBalanceData' })
export class PreBalanceData {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantID!: string;

  @Column({ type: 'uuid', nullable: true })
  storeID!: string | null;

  @Column({ type: 'int' })
  anio!: number;

  @Column('decimal', {
    precision: 14,
    scale: 2,
    default: 12000000,
    transformer: new ColumnNumericTransformer(),
  })
  capitalSocial!: number;

  @Column('decimal', {
    precision: 14,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  remanenteIvaAnterior!: number;

  @Column('decimal', {
    precision: 14,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  utilidadesAcumuladas!: number;

  @Column('decimal', {
    precision: 14,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  clientes!: number;

  @Column('decimal', {
    precision: 14,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  proveedores!: number;

  @Column('decimal', {
    precision: 14,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  honorariosAdicionales!: number;

  /**
   * Reservas del Patrimonio en el Tab 1 del Pre-Balance: monto libre
   * editable. NO es la provisión fiscal (PPM / Primera Categoría),
   * que vive en el bloque fiscal del reporte.
   */
  @Column('decimal', {
    precision: 14,
    scale: 2,
    default: 0,
    transformer: new ColumnNumericTransformer(),
  })
  reservas!: number;

  @CreateDateColumn({ type: 'timestamp with time zone', name: 'createdAt' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone', name: 'updatedAt' })
  updatedAt!: Date;
}
