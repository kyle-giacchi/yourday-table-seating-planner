import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import React from 'react';
import { AppDataProvider } from '@/contexts/AppDataProvider';
import { useAppData } from '@/contexts/AppDataContext';
import { STORAGE_KEY } from '@/services/DataRepository';
import { CURRENT_VERSION } from '@/utils/migrations';

const baseAppData = {
  version: CURRENT_VERSION,
  lastModified: Date.now(),
  tables: [],
  guests: [],
  assets: [],
  settings: {
    roomOutline: {
      x: 25,
      y: 20,
      width: 50,
      height: 50,
      realWorldWidth: 20,
      realWorldHeight: 20,
      isVisible: true,
    },
    roomBorder: {
      x: 20,
      y: 15,
      width: 60,
      height: 60,
      realWorldWidth: 20,
      realWorldHeight: 20,
      isVisible: false,
    },
    backgroundImage: { backgroundImage: null, imageOpacity: 0.3 },
    isReferenceLocked: false,
  },
};

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AppDataProvider>{children}</AppDataProvider>
);

describe('AppDataProvider — multi-tab sync', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('initial state reflects what is in localStorage', () => {
    const seeded = {
      ...baseAppData,
      guests: [
        {
          id: 'seed1',
          fullName: 'Seed Guest',
          firstName: 'Seed',
          lastName: 'Guest',
          party: 'Seed Party',
          mealSelection: 'Chicken',
        },
      ],
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));

    const { result } = renderHook(() => useAppData(), { wrapper });
    expect(result.current.guests).toHaveLength(1);
    expect(result.current.guests[0].fullName).toBe('Seed Guest');
  });

  it('storage event from another tab reloads state', () => {
    const { result } = renderHook(() => useAppData(), { wrapper });
    expect(result.current.guests).toHaveLength(0);

    const updated = {
      ...baseAppData,
      guests: [
        {
          id: 'tab-a',
          fullName: 'From Tab A',
          firstName: 'From',
          lastName: 'Tab',
          party: 'Remote',
          mealSelection: 'Beef',
        },
      ],
    };
    const newValue = JSON.stringify(updated);
    // Simulate the browser writing the same key in another tab, then firing
    // the cross-tab storage event on this tab.
    localStorage.setItem(STORAGE_KEY, newValue);

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_KEY,
          newValue,
          oldValue: null,
        }),
      );
    });

    expect(result.current.guests).toHaveLength(1);
    expect(result.current.guests[0].fullName).toBe('From Tab A');
  });

  it('ignores storage events for unrelated keys', () => {
    const { result } = renderHook(() => useAppData(), { wrapper });

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'some-other-key',
          newValue: 'anything',
        }),
      );
    });
    expect(result.current.guests).toHaveLength(0);
  });

  it('ignores storage clear events (newValue === null)', () => {
    const { result } = renderHook(() => useAppData(), { wrapper });

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_KEY,
          newValue: null,
          oldValue: 'something',
        }),
      );
    });
    expect(result.current.guests).toHaveLength(0);
  });
});

describe('AppDataProvider undo shortcuts', () => {
  const key = (init: KeyboardEventInit, target: EventTarget = window) =>
    act(() => {
      target.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
      );
    });
  const setup = () => {
    localStorage.clear();
    const hook = renderHook(() => useAppData(), { wrapper });
    act(() => hook.result.current.updateSettings((s) => ({ ...s, isReferenceLocked: true })));
    return hook;
  };

  it('Ctrl+Z undoes, Ctrl+Shift+Z and Ctrl+Y redo', () => {
    const { result } = setup();
    key({ key: 'z', ctrlKey: true });
    expect(result.current.settings.isReferenceLocked).toBe(false);
    key({ key: 'Z', ctrlKey: true, shiftKey: true });
    expect(result.current.settings.isReferenceLocked).toBe(true);
    key({ key: 'z', metaKey: true });
    key({ key: 'y', ctrlKey: true });
    expect(result.current.settings.isReferenceLocked).toBe(true);
  });

  it('is ignored while typing in an input', () => {
    const { result } = setup();
    const input = document.body.appendChild(document.createElement('input'));
    key({ key: 'z', ctrlKey: true }, input);
    expect(result.current.settings.isReferenceLocked).toBe(true);
    input.remove();
  });
});
