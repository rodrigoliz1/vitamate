/** Licencias de Premium: un pago, sin renovación. El cálculo de costos está en docs/financial/PRECIOS_2027.md. */
export const LICENSES = [
  { id: 'license_3', months: 3, amount: 99_900, currency: 'mxn' },
  { id: 'license_6', months: 6, amount: 179_900, currency: 'mxn' },
  { id: 'license_12', months: 12, amount: 329_900, currency: 'mxn' },
] as const;
export type License = (typeof LICENSES)[number];
export const licensePlan = (id: string | undefined): License | undefined => LICENSES.find((item) => item.id === id);
