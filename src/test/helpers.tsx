import React from 'react';
import type { Guest, Table, SeatingData } from '@/types/seating';
import { MemoryRouter } from 'react-router-dom';
import { AppDataProvider } from '@/contexts/AppDataProvider';
import { ColorThemeProvider } from '@/contexts/ColorThemeProvider';
import { MealOptionsProvider } from '@/contexts/MealOptionsProvider';
import { SeatingDataProvider } from '@/contexts/SeatingDataProvider';
import { AssignmentProvider } from '@/contexts/AssignmentProvider';
import { UIStateProvider } from '@/contexts/UIStateProvider';
import { RoomProvider } from '@/contexts/RoomProvider';
import { STORAGE_KEY } from '@/services/DataRepository';
import { CURRENT_VERSION } from '@/utils/migrations';

let counter = 0;
const nextId = () => `test-${++counter}`;

export const createMockGuest = (overrides: Partial<Guest> = {}): Guest => ({
  id: nextId(),
  fullName: 'Jane Doe',
  firstName: 'Jane',
  lastName: 'Doe',
  mealSelection: 'Chicken',
  party: 'Doe Family',
  ...overrides,
});

export const createMockTable = (overrides: Partial<Table> = {}): Table => ({
  id: nextId(),
  x: 100,
  y: 100,
  shape: 'round',
  capacity: 8,
  guests: [],
  name: 'Table 1',
  tableNumber: 1,
  tableSize: '60" diameter',
  commonUse: 'Standard banquet, weddings',
  defaultChairs: 8,
  maxChairs: 10,
  ...overrides,
});

export const createMockSeatingData = (overrides: Partial<SeatingData> = {}): SeatingData => ({
  tables: [],
  unassignedGuests: [],
  ...overrides,
});

/** Seed localStorage so the next AppDataProvider mount loads these tables/guests. */
export const seedAppData = (tables: Table[] = [], guests: Guest[] = []) =>
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ version: CURRENT_VERSION, lastModified: 0, tables, guests, assets: [] }),
  );

export const TestProviders = ({ children }: { children: React.ReactNode }) => (
  <MemoryRouter>
    <AppDataProvider>
      <ColorThemeProvider>
        <MealOptionsProvider>
          <SeatingDataProvider>
            <AssignmentProvider>
              <UIStateProvider>
                <RoomProvider>{children}</RoomProvider>
              </UIStateProvider>
            </AssignmentProvider>
          </SeatingDataProvider>
        </MealOptionsProvider>
      </ColorThemeProvider>
    </AppDataProvider>
  </MemoryRouter>
);
