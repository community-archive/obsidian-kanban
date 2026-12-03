import { TFile, TFolder } from 'obsidian';
import { StateManager } from 'src/StateManager';
import { applyTemplate } from 'src/components/helpers';

const illegalCharsRegEx = /[\/:"*?<>|]+/g;
const embedRegEx = /!?\[\[([^\]]*)\.[^\]]+\]\]/g;
const wikilinkRegEx = /!?\[\[([^\]]*)\]\]/g;
const mdLinkRegEx = /!?\[([^\]]*)\]\([^)]*\)/g;
const tagRegEx = /#([^ -⁯⸀-⹿'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\s\n\r]+)/g;
const condenceWhiteSpaceRE = /\s+/g;

/** Turn a card title into something usable as a note name. */
export function sanitizeNoteTitle(title: string) {
  return title
    .replace(embedRegEx, '$1')
    .replace(wikilinkRegEx, '$1')
    .replace(mdLinkRegEx, '$1')
    .replace(tagRegEx, '$1')
    .replace(illegalCharsRegEx, ' ')
    .trim()
    .replace(condenceWhiteSpaceRE, ' ');
}

/** Create the note for a card in the board's note folder (and apply the board's note template). */
export async function createNoteFromTitle(
  stateManager: StateManager,
  title: string,
  openInSplit: boolean
): Promise<TFile> {
  const { app } = stateManager;
  const folder = stateManager.getSetting('new-note-folder') as string | undefined;
  const templatePath = stateManager.getSetting('new-note-template') as string | undefined;

  const targetFolder = folder
    ? (app.vault.getAbstractFileByPath(folder) as TFolder)
    : app.fileManager.getNewFileParent(stateManager.file.path);

  const newFile = (await (app.fileManager as any).createNewMarkdownFile(
    targetFolder,
    title
  )) as TFile;

  // Templates are applied to the active file, so a note with a template has to be opened
  if (openInSplit || templatePath) {
    const newLeaf = app.workspace.splitActiveLeaf();

    await newLeaf.openFile(newFile);
    app.workspace.setActiveLeaf(newLeaf, false, true);
    await applyTemplate(stateManager, templatePath);
  }

  return newFile;
}

/**
 * The next free task number for a board: the board's first letter followed by the highest number
 * used so far plus one ("Tasks" board: T1, T2, ...). Numbers are read from note names anywhere in
 * the vault and from the card titles on the board itself, so numbers are never reused.
 */
export async function getNextTaskNumber(stateManager: StateManager, letter: string) {
  const numberRegEx = new RegExp(`^${letter}(\d+)\b`);
  const cardRegEx = new RegExp(`(?:\[\[(?:[^\]|]*\|)?|^- \[.\] )${letter}(\d+)\b`, 'gm');
  let max = 0;

  stateManager.app.vault.getMarkdownFiles().forEach((file) => {
    const match = file.basename.match(numberRegEx);
    if (match) max = Math.max(max, parseInt(match[1], 10));
  });

  const board = await stateManager.app.vault.cachedRead(stateManager.file);
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardRegEx.exec(board)) !== null) {
    max = Math.max(max, parseInt(cardMatch[1], 10));
  }

  return max + 1;
}

/**
 * Applies the board's "new card" settings to a card title that was just confirmed: prefixes the
 * next task number and/or creates a linked note. Returns the text the card should contain.
 */
export async function prepareNewCardTitle(stateManager: StateManager, rawTitle: string) {
  const title = rawTitle.trim();
  const numbered = !!stateManager.getSetting('new-card-number-prefix');
  const createNote = !!stateManager.getSetting('new-card-create-note');

  // Leave empty, multi-line and already-linked cards alone
  if (!title || (!numbered && !createNote) || /[\r\n]|\[\[|\]\(/.test(title)) return rawTitle;

  try {
    let fullTitle = title;

    if (numbered) {
      const letter = (stateManager.file.basename.match(/[\p{L}\p{N}]/u)?.[0] ?? '').toUpperCase();

      // A title that already starts with a task number keeps it
      if (letter && !new RegExp(`^${letter}\d+\b`).test(title)) {
        fullTitle = `${letter}${await getNextTaskNumber(stateManager, letter)} - ${title}`;
      }
    }

    if (!createNote) return fullTitle;

    const noteTitle = sanitizeNoteTitle(fullTitle);
    const file = await createNoteFromTitle(stateManager, noteTitle, false);

    // generateMarkdownLink() adds an alias when the note name differs from the card title
    return stateManager.app.fileManager.generateMarkdownLink(
      file,
      stateManager.file.path,
      undefined,
      file.basename === fullTitle ? undefined : fullTitle
    );
  } catch (e) {
    console.error(e);
    return rawTitle;
  }
}
