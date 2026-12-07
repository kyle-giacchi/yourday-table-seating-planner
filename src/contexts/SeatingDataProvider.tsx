import type { ReactNode } from 'react';
import { useMemo } from 'react';
import { useAppData } from '@/contexts/AppDataContext';
import { SeatingDataContext } from './SeatingDataContext';
import { useSeatingOperations } from './seating/useSeatingOperations';

interface SeatingDataProviderProps {
  children: ReactNode;
}

// Reads tables / guests / assets straight from the project store snapshot;
// every operation is a store update (see useSeatingOperations).
export const SeatingDataProvider = ({ children }: SeatingDataProviderProps) => {
  const { tables, guests, assets, updateData } = useAppData();
  const ops = useSeatingOperations(updateData);

  const contextValue = useMemo(
    () => ({
      seatingData: { tables, unassignedGuests: guests },
      assets,
      ...ops,
    }),
    [tables, guests, assets, ops],
  );

  return <SeatingDataContext.Provider value={contextValue}>{children}</SeatingDataContext.Provider>;
};
