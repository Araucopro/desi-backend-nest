import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CreateFixedAssetDto,
  UpdateFixedAssetDto,
  UpsertPreBalanceDatosDto,
} from './pre-balance-datos.dto';

const storeId = '550e8400-e29b-41d4-a716-446655440000';

describe('contrato de datos del Pre-Balance', () => {
  it.each([200, 201, 255])(
    'admite descripciones de %i caracteres',
    (length) => {
      expect(
        validateSync(
          plainToInstance(CreateFixedAssetDto, {
            storeId,
            descripcion: 'x'.repeat(length),
            valorOriginal: 100000.5,
            depAnual: 20.5,
          }),
        ),
      ).toEqual([]);
      expect(
        validateSync(
          plainToInstance(UpdateFixedAssetDto, {
            descripcion: 'x'.repeat(length),
            valorOriginal: 100000.5,
          }),
        ),
      ).toEqual([]);
    },
  );

  it('rechaza descripciones mayores al l?mite de persistencia', () => {
    for (const dto of [
      plainToInstance(CreateFixedAssetDto, {
        storeId,
        descripcion: 'x'.repeat(256),
        valorOriginal: 1000,
        depAnual: 20,
      }),
      plainToInstance(UpdateFixedAssetDto, { descripcion: 'x'.repeat(256) }),
    ]) {
      expect(validateSync(dto).map((error) => error.property)).toContain(
        'descripcion',
      );
    }
  });

  it('conserva montos decimales y utilidades acumuladas negativas', () => {
    expect(
      validateSync(
        plainToInstance(UpsertPreBalanceDatosDto, {
          anio: 2026,
          storeId,
          capitalSocial: 1000.5,
          remanenteIvaAnterior: 500.25,
          utilidadesAcumuladas: -100.5,
          clientes: 1500.5,
          proveedores: 450.75,
          honorariosAdicionales: 10.25,
          reservas: 5.5,
        }),
      ),
    ).toEqual([]);
  });
});
