import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateStoreDto } from './create-store.dto';
import { UpdateStoreDto } from './update-store.dto';
import { StoreType } from '../entities/store.entity';
import { MarkupMayoristaPreset, TaxRegime } from '../store-pricing-tax-config';

const baseStore = {
  location: 'Providencia',
  rut: '76283592-1',
  address: 'Av. Siempre Viva 742',
  phone: '+56912345678',
  city: 'Santiago',
  email: 'contacto@tienda.com',
  name: 'Tienda Principal',
  type: StoreType.THIRD_PARTY,
};

function errorsFor(dto: object): string[] {
  return validateSync(dto).map((error) => error.property);
}

describe('CreateStoreDto — Mark-up, Impuestos & Reservas', () => {
  it('acepta una tienda sin la configuración nueva (compatibilidad)', () => {
    expect(errorsFor(plainToInstance(CreateStoreDto, baseStore))).toEqual([]);
  });

  it('acepta la configuración completa de la sección', () => {
    expect(
      errorsFor(
        plainToInstance(CreateStoreDto, {
          ...baseStore,
          ppmRate: 1,
          markupGeneral: 2.2,
          markupMayoristaMin: 1.2,
          markupMayoristaMax: 1.999,
          markupMayoristaPreset: MarkupMayoristaPreset.SUPERMERCADO,
          taxRegime: TaxRegime.PRO_PYME_GENERAL,
          primeraCategoriaRate: 12.5,
        }),
      ),
    ).toEqual([]);
  });

  it('acepta null para volver a los defaults / tasa sugerida', () => {
    expect(
      errorsFor(
        plainToInstance(CreateStoreDto, {
          ...baseStore,
          ppmRate: null,
          markupGeneral: null,
          markupMayoristaMin: null,
          markupMayoristaMax: null,
          markupMayoristaPreset: null,
          taxRegime: null,
          primeraCategoriaRate: null,
        }),
      ),
    ).toEqual([]);
    expect(
      errorsFor(
        plainToInstance(UpdateStoreDto, { primeraCategoriaRate: null }),
      ),
    ).toEqual([]);
  });

  it.each([
    ['markupGeneral', 0.5],
    ['markupGeneral', 20.1],
    ['markupMayoristaMin', 0.05],
    ['markupMayoristaMin', 10],
    ['markupMayoristaMax', 0],
    ['markupMayoristaMax', 9.9995],
    ['primeraCategoriaRate', -1],
    ['primeraCategoriaRate', 40.1],
    ['ppmRate', 10.1],
  ])('rechaza %s fuera de rango (%s)', (property, value) => {
    expect(
      errorsFor(
        plainToInstance(CreateStoreDto, { ...baseStore, [property]: value }),
      ),
    ).toContain(property);
    expect(
      errorsFor(plainToInstance(UpdateStoreDto, { [property]: value })),
    ).toContain(property);
  });

  it('acepta los bordes de cada rango', () => {
    expect(
      errorsFor(
        plainToInstance(CreateStoreDto, {
          ...baseStore,
          markupGeneral: 1,
          markupMayoristaMin: 0.1,
          markupMayoristaMax: 9.999,
          primeraCategoriaRate: 40,
        }),
      ),
    ).toEqual([]);
    expect(
      errorsFor(
        plainToInstance(UpdateStoreDto, {
          markupGeneral: 20,
          primeraCategoriaRate: 0,
        }),
      ),
    ).toEqual([]);
  });

  it('rechaza preset y régimen fuera del enum', () => {
    expect(
      errorsFor(
        plainToInstance(CreateStoreDto, {
          ...baseStore,
          markupMayoristaPreset: 'minimarket',
          taxRegime: 'renta_presunta',
        }),
      ),
    ).toEqual(expect.arrayContaining(['markupMayoristaPreset', 'taxRegime']));
  });
});
