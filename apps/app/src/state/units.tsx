import { createContext, useContext, type ReactNode } from 'react';
import { METRIC_UNITS, type MeasurementUnits } from '@vitamate/domain';

const UnitsContext = createContext<MeasurementUnits>(METRIC_UNITS);

export function UnitsProvider({ units, children }: { units?: MeasurementUnits; children: ReactNode }) {
  return <UnitsContext.Provider value={units ?? METRIC_UNITS}>{children}</UnitsContext.Provider>;
}

export const useUnits = (): MeasurementUnits => useContext(UnitsContext);
