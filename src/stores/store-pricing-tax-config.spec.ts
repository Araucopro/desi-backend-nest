import {
  MarkupMayoristaPreset,
  resolvePrimeraCategoriaRate,
  resolveStorePricingTaxConfig,
  TaxRegime,
} from './store-pricing-tax-config';

describe('resolveStorePricingTaxConfig', () => {
  it('aplica los defaults de la maqueta cuando no hay valores guardados', () => {
    expect(resolveStorePricingTaxConfig({}, 2026)).toEqual({
      markupGeneral: 2.2,
      markupMayoristaMin: 1.2,
      markupMayoristaMax: 1.999,
      markupMayoristaPreset: MarkupMayoristaPreset.SUPERMERCADO,
      taxRegime: TaxRegime.PRO_PYME_GENERAL,
      ppmRate: 1,
      primeraCategoriaRate: 12.5,
      primeraCategoriaRateEsOverride: false,
    });
    expect(
      resolveStorePricingTaxConfig(
        {
          markupGeneral: null,
          markupMayoristaMin: null,
          markupMayoristaMax: null,
          markupMayoristaPreset: null,
          taxRegime: null,
          primeraCategoriaRate: null,
          ppmRate: null,
        },
        2026,
      ).markupGeneral,
    ).toBe(2.2);
  });

  it('respeta los valores guardados', () => {
    const config = resolveStorePricingTaxConfig(
      {
        markupGeneral: 2.5,
        markupMayoristaMin: 1.6,
        markupMayoristaMax: 2.999,
        markupMayoristaPreset: MarkupMayoristaPreset.RETAIL,
        taxRegime: TaxRegime.SEMI_INTEGRADO,
        ppmRate: 2.5,
      },
      2026,
    );
    expect(config.markupGeneral).toBe(2.5);
    expect(config.markupMayoristaMin).toBe(1.6);
    expect(config.markupMayoristaMax).toBe(2.999);
    expect(config.markupMayoristaPreset).toBe(MarkupMayoristaPreset.RETAIL);
    expect(config.ppmRate).toBe(2.5);
  });
});

describe('resolvePrimeraCategoriaRate', () => {
  it('Pro Pyme General sigue el calendario 12,5 / 15 / 25', () => {
    expect(resolvePrimeraCategoriaRate({}, 2025)).toBe(12.5);
    expect(resolvePrimeraCategoriaRate({}, 2027)).toBe(12.5);
    expect(resolvePrimeraCategoriaRate({}, 2028)).toBe(15);
    expect(resolvePrimeraCategoriaRate({}, 2029)).toBe(25);
    expect(
      resolvePrimeraCategoriaRate(
        { taxRegime: TaxRegime.PRO_PYME_GENERAL },
        2030,
      ),
    ).toBe(25);
  });

  it('Semi Integrado sugiere 27% y Pro Pyme Transparente 0%', () => {
    expect(
      resolvePrimeraCategoriaRate(
        { taxRegime: TaxRegime.SEMI_INTEGRADO },
        2026,
      ),
    ).toBe(27);
    expect(
      resolvePrimeraCategoriaRate(
        { taxRegime: TaxRegime.PRO_PYME_TRANSPARENTE },
        2026,
      ),
    ).toBe(0);
  });

  it('el override guardado manda sobre la sugerida, incluido el 0', () => {
    expect(
      resolvePrimeraCategoriaRate(
        { taxRegime: TaxRegime.SEMI_INTEGRADO, primeraCategoriaRate: 10 },
        2026,
      ),
    ).toBe(10);
    expect(resolvePrimeraCategoriaRate({ primeraCategoriaRate: 0 }, 2026)).toBe(
      0,
    );
    expect(
      resolveStorePricingTaxConfig({ primeraCategoriaRate: 10 }, 2026)
        .primeraCategoriaRateEsOverride,
    ).toBe(true);
  });
});
