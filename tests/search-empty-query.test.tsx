import { render } from 'preact/compat';
import { describe, expect, it, vi } from 'vitest';

import { useSearchValue } from 'src/components/helpers';
import type { Board } from 'src/types';

function Probe(props: {
  board: Board;
  setIsSearching: (v: boolean) => void;
  onContext: (ctx: ReturnType<typeof useSearchValue>) => void;
}) {
  const ctx = useSearchValue(
    props.board,
    'tag',
    vi.fn(),
    vi.fn(),
    props.setIsSearching as any
  );
  props.onContext(ctx);
  return null;
}

describe('useSearchValue.search', () => {
  it('empty query clears searching state and never sets it true', () => {
    let captured: ReturnType<typeof useSearchValue> | null = null;
    const setIsSearching = vi.fn();
    const board = { children: [] } as unknown as Board;

    const container = document.createElement('div');
    document.body.appendChild(container);
    render(
      <Probe
        board={board}
        onContext={(ctx) => {
          captured = ctx;
        }}
        setIsSearching={setIsSearching}
      />,
      container
    );

    captured!.search('', true);

    expect(setIsSearching).toHaveBeenCalledWith(false);
    expect(setIsSearching).not.toHaveBeenCalledWith(true);
  });
});
