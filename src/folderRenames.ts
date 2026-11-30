import { fromMarkdown } from 'mdast-util-from-markdown';
import { TFile } from 'obsidian';

import { Board, Item } from './components/types';
import { readFolderMarker, withFolderMarker } from './folderCards';
import type KanbanPlugin from './main';
import { frontmatterKey } from './parsers/common';

function movedPath(path: string | undefined, from: string, to: string) {
  if (typeof path === 'string' && (path === from || path.startsWith(from + '/')))
    return to + path.slice(from.length);
}

function updateBoard(board: Board, from: string, to: string) {
  let changed = false;
  const rewrite = (item: Item) => {
    const folderPath = movedPath(item.data.folderPath, from, to);
    if (!folderPath) return item;
    changed = true;
    return { ...item, data: { ...item.data, folderPath } };
  };
  const children = board.children.map((lane) => {
    const items = lane.children.map(rewrite);
    return items.some((item, i) => item !== lane.children[i]) ? { ...lane, children: items } : lane;
  });
  const archive = board.data.archive.map(rewrite);
  const projectRoot = movedPath(board.data.settings['project-root'], from, to);
  if (!changed && !projectRoot) return board;
  const settings = projectRoot
    ? { ...board.data.settings, 'project-root': projectRoot }
    : board.data.settings;
  return { ...board, children, data: { ...board.data, archive, settings } };
}

// Replace just the binding in top-level task rows. Fenced examples and settings are outside these lists.
function updateMarkdown(md: string, from: string, to: string) {
  const footerStart = md.lastIndexOf('\n%% kanban:settings');
  if (footerStart !== -1 && md.includes('"project-root"', footerStart)) {
    // The board settings writer stores one JSON object in the final fenced footer.
    const footer = md
      .slice(footerStart + 1)
      .replace(
        /(^%% kanban:settings\r?\n```\r?\n)([\s\S]*?)(\r?\n```\r?\n%%\s*$)/,
        (whole, head, body, tail) => {
          try {
            const settings = JSON.parse(body);
            const root = movedPath(settings['project-root'], from, to);
            return root
              ? head + JSON.stringify({ ...settings, 'project-root': root }) + tail
              : whole;
          } catch {
            return whole;
          }
        }
      );
    md = md.slice(0, footerStart + 1) + footer;
  }
  if (!md.includes('%% kanban-folder:v1 ')) return md;
  const edits: Array<{ start: number; end: number; text: string }> = [];
  for (const node of fromMarkdown(md).children) {
    if (node.type !== 'list') continue;
    for (const item of node.children) {
      const start = item.position.start.offset;
      const line = md.slice(start, item.position.end.offset).split('\n', 1)[0];
      const task = /^(?:[-+*]|\d{1,9}[.)])[ \t]+\[[^\]]\][ \t]+/.exec(line);
      if (!task) continue;
      const binding = readFolderMarker(line.slice(task[0].length));
      const path = binding && movedPath(binding.path, from, to);
      if (path)
        edits.push({
          start: start + task[0].length + binding.start,
          end: start + task[0].length + binding.end,
          text:
            binding.start === 0
              ? withFolderMarker('', path).trimStart()
              : withFolderMarker('', path),
        });
    }
  }
  for (const edit of edits.reverse()) md = md.slice(0, edit.start) + edit.text + md.slice(edit.end);
  return md;
}

export async function updateFolderReferences(plugin: KanbanPlugin, from: string, to: string) {
  const { vault, metadataCache } = plugin.app;
  const updated = new Set<TFile>();
  const updateOpen = (file: TFile) => {
    const manager = plugin.stateManagers.get(file);
    if (!manager?.state || manager.hasError()) return false;
    const next = updateBoard(manager.state, from, to);
    if (next !== manager.state) manager.setState(next);
    updated.add(file);
    return true;
  };
  for (const file of plugin.stateManagers.keys()) updateOpen(file);
  for (const file of vault.getMarkdownFiles()) {
    const frontmatter = metadataCache.getFileCache(file)?.frontmatter;
    if (updated.has(file) || !frontmatter?.[frontmatterKey]) continue;
    if (
      typeof frontmatter['project-root'] === 'string' &&
      movedPath(frontmatter['project-root'], from, to)
    ) {
      await plugin.app.fileManager.processFrontMatter(file, (metadata) => {
        const next = movedPath(metadata['project-root'], from, to);
        if (next) metadata['project-root'] = next;
      });
    }
    const source = await vault.cachedRead(file);
    const next = updateMarkdown(source, from, to);
    if (next === source || updateOpen(file)) continue;
    await vault.process(file, (latest) =>
      latest === source ? next : updateMarkdown(latest, from, to)
    );
  }
}
