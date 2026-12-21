import { describe, expect, it, vi } from 'vitest';

import { ListFormat } from 'src/parsers/List';
import { hydratePostOp } from 'src/parsers/helpers/hydrateBoard';
import type { Board, Item } from 'src/components/types';

import { createMockFile, createMockStateManager } from './helpers/stateManager';

function createFormat(options: Record<string, any> = {}) {
  const { stateManager, settings, files, file, app } = createMockStateManager({
    stateManager: { hasError: vi.fn(() => false) },
    ...options,
  });
  (globalThis as any).app = app;
  return { format: new ListFormat(stateManager as any), stateManager, settings, files, file, app };
}

const md = (body: string) => `---\n---\n${body}`;

describe('hydration on diff/patch path', () => {
  it('clears hydrated date when the date trigger is removed from card text', () => {
    const { format, stateManager } = createFormat();

    const board1 = format.mdToBoard(md('## Lane\n\n- [ ] task @{2024-01-15}\n'));
    const item1 = board1.children[0].children[0] as Item;
    expect(item1.data.metadata.date).toBeTruthy();

    stateManager.state = board1;
    const board2 = format.mdToBoard(md('## Lane\n\n- [ ] task\n'));
    const item2 = board2.children[0].children[0] as Item;

    expect(item2.data.metadata.dateStr).toBeUndefined();
    expect(item2.data.metadata.date).toBeUndefined();
  });

  it('rebuilds titleSearch from patched titleSearchRaw on text edit', () => {
    const { format, stateManager } = createFormat();

    const board1 = format.mdToBoard(md('## Lane\n\n- [ ] alpha beta\n'));
    stateManager.state = board1;
    const board2 = format.mdToBoard(md('## Lane\n\n- [ ] alpha\n'));
    const item2 = board2.children[0].children[0] as Item;

    expect(item2.data.titleSearchRaw).not.toContain('beta');
    expect(item2.data.titleSearch).not.toContain('beta');
  });

  it('hydrates items in a newly added lane', () => {
    const { format, stateManager } = createFormat();

    const board1 = format.mdToBoard(md('## Lane\n\n- [ ] first\n'));
    stateManager.state = board1;
    const board2 = format.mdToBoard(
      md('## Lane\n\n- [ ] first\n\n## Lane2\n\n- [ ] dated @{2024-05-05}\n')
    );

    expect(board2.children.length).toBe(2);
    const item = board2.children[1].children[0] as Item;
    expect(item.data.metadata.date).toBeTruthy();
  });

  it('re-resolves file metadata when the card link target changes', () => {
    const noteA = createMockFile('a.md');
    const noteB = createMockFile('b.md');
    const { format, stateManager } = createFormat({
      files: { a: noteA, b: noteB },
    });

    const board1 = format.mdToBoard(md('## Lane\n\n- [ ] see [[a]]\n'));
    const item1 = board1.children[0].children[0] as Item;
    expect(item1.data.metadata.file?.path).toBe('a.md');

    stateManager.state = board1;
    const board2 = format.mdToBoard(md('## Lane\n\n- [ ] see [[b]]\n'));
    const item2 = board2.children[0].children[0] as Item;

    expect(item2.data.metadata.file?.path).toBe('b.md');
  });
});

describe('hydratePostOp op filtering', () => {
  function fixture() {
    const { format, stateManager } = createFormat();
    const board = format.mdToBoard(md('## Lane\n\n- [ ] task @{2024-01-15}\n')) as Board;
    return { format, stateManager, board };
  }

  it('ignores ops under data.archive', () => {
    const { stateManager, board } = fixture();
    const item = board.children[0].children[0] as Item;
    item.data.metadata.date = undefined;

    hydratePostOp(stateManager as any, board, [
      {
        op: 'replace',
        path: ['data', 'archive', 0, 'children', 0, 'data', 'metadata', 'dateStr'],
        value: '2024-01-15',
      },
    ]);

    expect(item.data.metadata.date).toBeUndefined();
  });

  it('hydrates on remove ops touching fileMetadata segments', () => {
    const { stateManager, board } = fixture();
    const item = board.children[0].children[0] as Item;
    item.data.titleSearch = 'stale';

    hydratePostOp(stateManager as any, board, [
      {
        op: 'remove',
        path: ['children', 0, 'children', 0, 'data', 'metadata', 'fileMetadata', 'foo'],
      },
    ]);

    expect(item.data.titleSearch).not.toBe('stale');
  });
});
