import { describe, expect, it } from 'vitest';

import { hasFrontmatterKeyRaw } from 'src/helpers';

describe('hasFrontmatterKeyRaw', () => {
  it('matches the kanban-plugin frontmatter key', () => {
    expect(hasFrontmatterKeyRaw('---\nkanban-plugin: board\n---\n# Title')).toBe(true);
  });

  it('does not match keys that merely contain the key as a substring', () => {
    expect(hasFrontmatterKeyRaw('---\nkanban-plugin-extra: board\n---\n# Title')).toBe(false);
    expect(hasFrontmatterKeyRaw('---\nsome-kanban-plugin: board\n---\n# Title')).toBe(false);
  });

  it('does not match the key appearing only in a value', () => {
    expect(hasFrontmatterKeyRaw('---\nother: kanban-plugin\n---\n# Title')).toBe(false);
  });

  it('returns false without frontmatter or without the key', () => {
    expect(hasFrontmatterKeyRaw('# Title\nno frontmatter')).toBe(false);
    expect(hasFrontmatterKeyRaw('---\nother: value\n---\n# Title')).toBe(false);
    expect(hasFrontmatterKeyRaw('')).toBe(false);
  });
});
