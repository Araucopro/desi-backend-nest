/**
 * Configuración por tienda de la sección "Mark-up, Impuestos & Reservas"
 * (Configuración → Política de precios y provisiones fiscales, maqueta
 * §5.11). Las columnas en `Store` son nullable: `null` significa "sin
 * valor guardado" y acá viven los defaults que se aplican en código, para
 * que el front, el Pre-Balance y cualquier otro reporte usen UNA sola
 * fuente de verdad.
 */

/** Preset de rubro para el mark-up mayorista (piso/techo sugeridos). */
export enum MarkupMayoristaPreset {
  RETAIL = 'retail',
  SUPERMERCADO = 'supermercado',
  FERRETERIA = 'ferreteria',
  OTROS = 'otros',
}

/** Régimen tributario de la tienda para la provisión de Primera Categoría. */
export enum TaxRegime {
  PRO_PYME_GENERAL = 'pro_pyme_general',
  SEMI_INTEGRADO = 'semi_integrado',
  PRO_PYME_TRANSPARENTE = 'pro_pyme_transparente',
}

/** Factor general por defecto: Precio Plaza = Costo Neto × 2,200 (con IVA). */
export const DEFAULT_MARKUP_GENERAL = 2.2;
/** Piso mayorista por defecto (preset supermercado). */
export const DEFAULT_MARKUP_MAYORISTA_MIN = 1.2;
/** Techo mayorista por defecto (preset supermercado). */
export const DEFAULT_MARKUP_MAYORISTA_MAX = 1.999;
export const DEFAULT_MARKUP_MAYORISTA_PRESET =
  MarkupMayoristaPreset.SUPERMERCADO;
export const DEFAULT_TAX_REGIME = TaxRegime.PRO_PYME_GENERAL;

/**
 * Tasa PPM por defecto (1,0%) cuando la tienda no tiene una guardada en
 * configuración (Store.ppmRate). La tasa guardada siempre manda; este valor
 * es solo el respaldo, no una tasa fija del reporte (decisión de Miguel
 * 2026-12-03: la de Configuración manda sobre el 3% y el 0,25% de la
 * maqueta).
 */
export const DEFAULT_PPM_RATE = 1;

/** Piso/techo mayorista sugeridos por preset de rubro (maqueta §5.11). */
export const MARKUP_MAYORISTA_PRESETS: Record<
  MarkupMayoristaPreset,
  { min: number; max: number }
> = {
  [MarkupMayoristaPreset.RETAIL]: { min: 1.6, max: 2.999 },
  [MarkupMayoristaPreset.SUPERMERCADO]: { min: 1.2, max: 1.999 },
  [MarkupMayoristaPreset.FERRETERIA]: { min: 1.2, max: 1.999 },
  [MarkupMayoristaPreset.OTROS]: { min: 1.4, max: 2.499 },
};

/**
 * Tasa de provisión del Impuesto de Primera Categoría, Pro Pyme General
 * (14D), según el calendario de la Ley Nº 21.755: 12,5% 2025–2027,
 * 15% 2028, 25% 2029 en adelante.
 */
export function tasaPrimeraCategoriaProPyme(anio: number): number {
  if (anio <= 2027) return 12.5;
  if (anio === 2028) return 15;
  return 25;
}

/** Valores tal como se guardan en Store (todos nullable). */
export type StorePricingTaxConfigInput = {
  markupGeneral?: number | string | null;
  markupMayoristaMin?: number | string | null;
  markupMayoristaMax?: number | string | null;
  markupMayoristaPreset?: MarkupMayoristaPreset | string | null;
  taxRegime?: TaxRegime | string | null;
  primeraCategoriaRate?: number | string | null;
  ppmRate?: number | string | null;
};

/** Configuración efectiva: defaults aplicados, sin nulos. */
export type ResolvedStorePricingTaxConfig = {
  markupGeneral: number;
  markupMayoristaMin: number;
  markupMayoristaMax: number;
  markupMayoristaPreset: MarkupMayoristaPreset;
  taxRegime: TaxRegime;
  ppmRate: number;
  /**
   * Tasa de Primera Categoría efectiva para el año pedido: la guardada si
   * existe (override del contador); si no, la sugerida por régimen —
   * Semi Integrado 27%, Pro Pyme Transparente 0%, Pro Pyme General según
   * calendario (12,5% 2025–2027, 15% 2028, 25% 2029+).
   */
  primeraCategoriaRate: number;
  /** True si la tasa efectiva viene del override guardado, no de la sugerida. */
  primeraCategoriaRateEsOverride: boolean;
};

function toFiniteNumber(
  value: number | string | null | undefined,
): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveTaxRegime(value: TaxRegime | string | null | undefined) {
  return (Object.values(TaxRegime) as string[]).includes(value ?? '')
    ? (value as TaxRegime)
    : DEFAULT_TAX_REGIME;
}

function resolvePreset(
  value: MarkupMayoristaPreset | string | null | undefined,
) {
  return (Object.values(MarkupMayoristaPreset) as string[]).includes(
    value ?? '',
  )
    ? (value as MarkupMayoristaPreset)
    : DEFAULT_MARKUP_MAYORISTA_PRESET;
}

/**
 * Tasa de Primera Categoría efectiva: el override guardado manda; sin
 * override, la sugerida según régimen y año.
 */
export function resolvePrimeraCategoriaRate(
  input: Pick<StorePricingTaxConfigInput, 'taxRegime' | 'primeraCategoriaRate'>,
  anio: number,
): number {
  const override = toFiniteNumber(input.primeraCategoriaRate);
  if (override !== null) return override;
  switch (resolveTaxRegime(input.taxRegime)) {
    case TaxRegime.SEMI_INTEGRADO:
      return 27;
    case TaxRegime.PRO_PYME_TRANSPARENTE:
      return 0;
    case TaxRegime.PRO_PYME_GENERAL:
    default:
      return tasaPrimeraCategoriaProPyme(anio);
  }
}

/** Aplica los defaults de la sección a los valores guardados de una tienda. */
export function resolveStorePricingTaxConfig(
  input: StorePricingTaxConfigInput,
  anio: number,
): ResolvedStorePricingTaxConfig {
  return {
    markupGeneral:
      toFiniteNumber(input.markupGeneral) ?? DEFAULT_MARKUP_GENERAL,
    markupMayoristaMin:
      toFiniteNumber(input.markupMayoristaMin) ?? DEFAULT_MARKUP_MAYORISTA_MIN,
    markupMayoristaMax:
      toFiniteNumber(input.markupMayoristaMax) ?? DEFAULT_MARKUP_MAYORISTA_MAX,
    markupMayoristaPreset: resolvePreset(input.markupMayoristaPreset),
    taxRegime: resolveTaxRegime(input.taxRegime),
    ppmRate: toFiniteNumber(input.ppmRate) ?? DEFAULT_PPM_RATE,
    primeraCategoriaRate: resolvePrimeraCategoriaRate(input, anio),
    primeraCategoriaRateEsOverride:
      toFiniteNumber(input.primeraCategoriaRate) !== null,
  };
}
