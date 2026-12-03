import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { ColumnNumericTransformer } from '../../common/transformers/numeric.transformer';

/**
 * Activo fijo del Pre-Balance (Tab 2: Balance de Trabajo).
 * Depreciación lineal: la depreciación del año y el valor libro se
 * calculan en el engine, no se guardan (dep = redondeo(original × %/100);
 * valor libro = máx(0, original − dep)).
 *
 * `vidaUtilMeses` existe solo para el modelo del Tab 1 de la maqueta
 * (60/36/36 en los ejemplos); en el Tab 2 no se usa.
 */
@Entity({ name: 'FixedAsset' })
@Index(['tenantID', 'storeID'])
export class FixedAsset {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  tenantID!: string;

  @Column({ type: 'uuid' })
  storeID!: string;

  @Column({ type: 'varchar', length: 255 })
  descripcion!: string;

  @Column('decimal', {
    precision: 14,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  valorOriginal!: number;

  @Column('decimal', {
    precision: 5,
    scale: 2,
    transformer: new ColumnNumericTransformer(),
  })
  depAnual!: number;

  @Column({ type: 'int', nullable: true })
  vidaUtilMeses!: number | null;

  @CreateDateColumn({ type: 'timestamp with time zone', name: 'createdAt' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone', name: 'updatedAt' })
  updatedAt!: Date;
}
