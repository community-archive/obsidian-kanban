import { CoordinateShift } from '../types';

const storageKey = 'kanban-scroll-state';
let cache: Record<string, CoordinateShift> | null = null;
let saveTimer: number | undefined;

function load() {
  if (!cache) {
    try {
      cache = JSON.parse(window.localStorage.getItem(storageKey) || '{}');
    } catch (e) {
      cache = {};
    }
  }

  return cache;
}

/**
 * Scroll positions that outlive the view (navigating away and back, reloading the board after the
 * file changed, restarting Obsidian). Keys must be stable, unlike the generated entity ids.
 */
export function getPersistedScroll(key: string): CoordinateShift | undefined {
  return load()[key];
}

export function setPersistedScroll(key: string, state: CoordinateShift) {
  load()[key] = state;

  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(cache));
    } catch (e) {
      // Storage unavailable or full; the in-memory copy still works for this session
    }
  }, 500);
}
