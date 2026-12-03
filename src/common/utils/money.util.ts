export const TAX_RATE = 0.19;

/**
 * Redondea a CLP entero para la frontera tributaria (SII/Openfactura).
 * Los valores internos que requieren centavos (ej. cogs) no deben pasar por
 * aquí; usan toMoney() en sus respectivos engines.
 */
export function roundClp(value: number): number {
  return Math.round(value);
}

/**
 * Redondeo de caja en CLP, regla de la tienda: los centavos no van.
 * Si el primer decimal es 6 o más se redondea hacia arriba; si es 5 o
 * menos, hacia abajo. Distinto de Math.round: un .5 queda abajo
 * (ej. 301.5 -> 301, 12896.7 -> 12897).
 * Es el redondeo que debe usar el carrito, para que lo que se cobra
 * coincida con el total de la venta.
 */
export function roundClpCash(value: number): number {
  return Math.floor(value + 0.4 + 1e-9);
}

/**
 * Política total-first para documentos con IVA incluido:
 * el neto se deriva del total redondeado y el IVA es el residuo exacto.
 */
export function splitIvaIncluded(total: number): {
  netTotal: number;
  taxTotal: number;
} {
  const netTotal = roundClp(total / (1 + TAX_RATE));
  return { netTotal, taxTotal: total - netTotal };
}
