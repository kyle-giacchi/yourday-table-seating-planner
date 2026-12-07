import type { Guest, Table } from '@/types/seating';

/**
 * Opt-in demo guest list, loaded only when the user clicks
 * "Try it with Demo Data!" on the Index page. First-time users
 * otherwise start with an empty guest list.
 */
export const DEMO_GUESTS: Guest[] = [
  { id: '1', fullName: 'Alice Johnson', mealSelection: 'Chicken', party: 'Johnson Family' },
  { id: '2', fullName: 'Bob Johnson', mealSelection: 'Beef', party: 'Johnson Family' },
  { id: '3', fullName: 'Carol Johnson', mealSelection: 'Vegetarian', party: 'Johnson Family' },
  { id: '4', fullName: 'David Smith', mealSelection: 'Fish', party: 'Smith Family' },
  { id: '5', fullName: 'Eve Smith', mealSelection: 'Vegan', party: 'Smith Family' },
  { id: '6', fullName: 'Frank Smith', mealSelection: 'Chicken', party: 'Smith Family' },
  { id: '7', fullName: 'Grace Wilson', mealSelection: 'Beef', party: 'Wilson Family' },
  { id: '8', fullName: 'Henry Davis', mealSelection: 'Vegetarian', party: 'Davis Family' },
  { id: '9', fullName: 'Iris Brown', mealSelection: 'Fish', party: 'Brown Family' },
  { id: '10', fullName: 'Jack Miller', mealSelection: 'Vegan', party: 'Miller Family' },
  { id: '11', fullName: 'Kate Anderson', mealSelection: 'Chicken', party: 'Anderson Family' },
  { id: '12', fullName: 'Luke Anderson', mealSelection: 'Beef', party: 'Anderson Family' },
  { id: '13', fullName: 'Mary Taylor', mealSelection: 'Vegetarian', party: 'Taylor Family' },
  { id: '14', fullName: 'Nick Taylor', mealSelection: 'Fish', party: 'Taylor Family' },
  { id: '15', fullName: 'Olivia White', mealSelection: 'Vegan', party: 'White Family' },
  { id: '16', fullName: 'Paul White', mealSelection: 'Chicken', party: 'White Family' },
  { id: '17', fullName: 'Quinn Moore', mealSelection: 'Beef', party: 'Moore Family' },
  { id: '18', fullName: 'Ruby Moore', mealSelection: 'Vegetarian', party: 'Moore Family' },
  { id: '19', fullName: 'Sam Clark', mealSelection: 'Fish', party: 'Clark Family' },
  { id: '20', fullName: 'Tina Clark', mealSelection: 'Vegan', party: 'Clark Family' },
  { id: '21', fullName: 'Uma Lewis', mealSelection: 'Chicken', party: 'Lewis Family' },
  { id: '22', fullName: 'Victor Lewis', mealSelection: 'Beef', party: 'Lewis Family' },
  { id: '23', fullName: 'Wendy Hall', mealSelection: 'Vegetarian', party: 'Hall Family' },
  { id: '24', fullName: 'Xavier Hall', mealSelection: 'Fish', party: 'Hall Family' },
  { id: '25', fullName: 'Yara Young', mealSelection: 'Vegan', party: 'Young Family' },
  { id: '26', fullName: 'Zach Young', mealSelection: 'Chicken', party: 'Young Family' },
  { id: '27', fullName: 'Amy King', mealSelection: 'Beef', party: 'King Family' },
  { id: '28', fullName: 'Ben King', mealSelection: 'Vegetarian', party: 'King Family' },
];

/** IDs of guests pre-assigned to demo tables (not in the unassigned list) */
const ASSIGNED_DEMO_IDS = new Set([
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8', // Table 1 (8 guests)
  '10',
  '11',
  '12',
  '13',
  '14',
  '15',
  '16',
  '17', // Table 2 (8 guests)
  '18',
  '19',
  '20',
  '21', // Table 3 (4 guests)
  '22',
  '23',
  '24', // Table 4 (3 guests)
]);

/** Unassigned demo guests — everyone not seated at a table */
export const DEMO_UNASSIGNED_GUESTS: Guest[] = DEMO_GUESTS.filter(
  (g) => !ASSIGNED_DEMO_IDS.has(g.id),
);

const demoGuest = (id: string): Guest => DEMO_GUESTS.find((g) => g.id === id)!;

/**
 * Four pre-built demo tables:
 * - Table 1: full at max capacity (8/8)
 * - Table 2: full at default capacity (8/8)
 * - Table 3: partially filled (4/8)
 * - Table 4: partially filled (3/6)
 */
export const DEMO_TABLES: Table[] = [
  {
    id: 'demo-table-1',
    x: 120,
    y: 100,
    shape: 'round',
    capacity: 8,
    name: 'Head Table',
    tableNumber: 1,
    tableSize: '48" diameter',
    commonUse: 'Small banquet, meeting',
    defaultChairs: 6,
    maxChairs: 8,
    guests: ['1', '2', '3', '4', '5', '6', '7', '8'].map(demoGuest),
  },
  {
    id: 'demo-table-2',
    x: 280,
    y: 100,
    shape: 'round',
    capacity: 10,
    name: 'Family Table',
    tableNumber: 2,
    tableSize: '60" diameter',
    commonUse: 'Standard banquet, weddings',
    defaultChairs: 8,
    maxChairs: 10,
    guests: ['10', '11', '12', '13', '14', '15', '16', '17'].map(demoGuest),
  },
  {
    id: 'demo-table-3',
    x: 120,
    y: 220,
    shape: 'round',
    capacity: 10,
    name: 'Friends Table',
    tableNumber: 3,
    tableSize: '60" diameter',
    commonUse: 'Standard banquet, weddings',
    defaultChairs: 8,
    maxChairs: 10,
    guests: ['18', '19', '20', '21'].map(demoGuest),
  },
  {
    id: 'demo-table-4',
    x: 280,
    y: 220,
    shape: 'round',
    capacity: 8,
    name: 'Colleagues Table',
    tableNumber: 4,
    tableSize: '48" diameter',
    commonUse: 'Small banquet, meeting',
    defaultChairs: 6,
    maxChairs: 8,
    guests: ['22', '23', '24'].map(demoGuest),
  },
];
