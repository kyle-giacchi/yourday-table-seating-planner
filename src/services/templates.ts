import { generateId } from '@/lib/idGenerator';
import {
  TABLE_SPECIFICATIONS,
  type RoomAsset,
  type RoomAssetType,
  type Table,
} from '@/types/seating';

/** Starting layout: tables + assets on the default 800x600 canvas, no guests. */
export interface TemplateLayout {
  tables: Table[];
  assets: RoomAsset[];
}

export interface StartingTemplate {
  id: string;
  name: string;
  description: string;
  build: () => TemplateLayout;
}

const spec = (shape: 'round' | 'rectangle', size: string) =>
  TABLE_SPECIFICATIONS.find((s) => s.shape === shape && s.size === size)!;

const table = (n: number, x: number, y: number, s: ReturnType<typeof spec>): Table => ({
  id: generateId('table'),
  x,
  y,
  shape: s.shape,
  capacity: s.defaultChairs,
  guests: [],
  name: `Table ${n}`,
  tableNumber: n,
  tableSize: s.size,
  commonUse: s.commonUse,
  defaultChairs: s.defaultChairs,
  maxChairs: s.maxChairs,
});

const asset = (type: RoomAssetType, x: number, y: number, rotation = 0): RoomAsset => ({
  id: generateId('asset'),
  type,
  x,
  y,
  rotation,
});

/** Rows x cols grid of tables centered on (cx, cy). */
const grid = (rows: number, cols: number, cx: number, cy: number, dx: number, dy: number) =>
  Array.from({ length: rows * cols }, (_, i) => ({
    x: cx - ((cols - 1) * dx) / 2 + (i % cols) * dx,
    y: cy - ((rows - 1) * dy) / 2 + Math.floor(i / cols) * dy,
  }));

export const STARTING_TEMPLATES: StartingTemplate[] = [
  {
    id: 'banquet-10-rounds',
    name: 'Banquet hall',
    description: '10 round tables of 8, dance floor and DJ',
    build: () => {
      const s = spec('round', '60" diameter');
      return {
        tables: grid(2, 5, 400, 230, 130, 140).map((p, i) => table(i + 1, p.x, p.y, s)),
        assets: [asset('dance-floor-medium', 400, 440), asset('dj-setup', 400, 540)],
      };
    },
  },
  {
    id: 'long-tables',
    name: 'Long tables',
    description: '6 rectangular banquet tables and a serving table',
    build: () => {
      const s = spec('rectangle', '96" x 30"');
      return {
        tables: grid(3, 2, 400, 280, 260, 110).map((p, i) => table(i + 1, p.x, p.y, s)),
        assets: [asset('serving-table', 400, 80)],
      };
    },
  },
  {
    id: 'cocktail',
    name: 'Cocktail',
    description: '12 small bistro tables around an open floor',
    build: () => {
      const s = spec('round', '30" diameter');
      return {
        tables: grid(3, 4, 400, 300, 120, 110).map((p, i) => table(i + 1, p.x, p.y, s)),
        assets: [asset('speaker', 120, 100), asset('speaker', 680, 100)],
      };
    },
  },
];
