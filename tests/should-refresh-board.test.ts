import { describe, expect, it } from 'vitest';

import { shouldRefreshBoard } from 'src/parsers/common';
import type { KanbanSettings } from 'src/Settings';

describe('shouldRefreshBoard', () => {
  it('returns true when date-display-format changes', () => {
    const oldSettings = { 'date-display-format': 'YYYY-MM-DD' } as KanbanSettings;
    const newSettings = { 'date-display-format': 'DD/MM/YYYY' } as KanbanSettings;

    expect(shouldRefreshBoard(oldSettings, newSettings)).toBe(true);
  });

  it('returns false when compared settings are unchanged', () => {
    const settings = { 'date-display-format': 'YYYY-MM-DD' } as KanbanSettings;

    expect(shouldRefreshBoard(settings, { ...settings })).toBe(false);
  });
});
