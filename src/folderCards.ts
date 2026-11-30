import { App, FuzzySuggestModal, Modal, Notice, Setting, TFile, TFolder, setIcon } from 'obsidian';

import { t } from './lang/helpers';

// The marker belongs to the first title line, immediately before an optional Obsidian block ID.
const marker = /(?:^| )%% kanban-folder:v1 ([^\s]+) %%(?=[ \t]*(?:\^[\w-]+[ \t]*)?(?:\r?\n|$))/;

export function readFolderMarker(content: string) {
  const line = content.split('\n', 1)[0];
  const match = marker.exec(line);
  if (!match || /^\s*(?:`{3,}|~{3,})/.test(line)) return;
  try {
    const parts = match[1].split('/').map(decodeURIComponent);
    if (parts.some((p) => !p || p === '.' || p === '..' || /[/\\\p{Cc}]/u.test(p))) return;
    return { path: parts.join('/'), start: match.index, end: match.index + match[0].length };
  } catch {
    return;
  }
}

export function withFolderMarker(title: string, path?: string) {
  if (!path) return title;
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return title.replace(/^[^\r\n]*/, (line) => line + ' %% kanban-folder:v1 ' + encoded + ' %%');
}

export function folderTitle(path: string) {
  // Escape ASCII punctuation so directory names are displayed literally by Markdown.
  return path
    .split('/')
    .pop()
    .replace(/[!-/:-@[-`{-~]/g, '\\$&');
}

export function folderCardText(folder: TFolder) {
  return withFolderMarker(folderTitle(folder.path), folder.path);
}

export class FolderPicker extends FuzzySuggestModal<TFolder> {
  constructor(
    app: App,
    private choose: (folder: TFolder) => void,
    private includeRoot = false
  ) {
    super(app);
    this.setPlaceholder(t('Choose a project folder'));
  }

  getItems() {
    const folders = this.app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && !f.isRoot());
    return this.includeRoot ? [this.app.vault.getRoot(), ...folders] : folders;
  }

  getItemText(folder: TFolder) {
    return folder.path;
  }
  onChooseItem(folder: TFolder) {
    this.choose(folder);
  }
}

export function browseFolder(app: App, path: string) {
  const folder = app.vault.getAbstractFileByPath(path);
  if (folder instanceof TFolder) new FolderContents(app, folder).open();
  else new Notice(t('Folder unavailable. Rebind it from the card menu.') + '\n' + path);
}

class FolderContents extends Modal {
  constructor(
    app: App,
    private root: TFolder
  ) {
    super(app);
  }

  onOpen() {
    this.showFolder(this.root);
  }

  private showFolder(folder: TFolder) {
    this.titleEl.setText(folder.name);
    this.contentEl.empty();
    if (folder !== this.root && folder.parent) {
      new Setting(this.contentEl).setName(folder.path).addButton((b) =>
        b
          .setIcon('arrow-up')
          .setTooltip(t('Parent folder'))
          .onClick(() => this.showFolder(folder.parent))
      );
    }
    const entries = folder.children
      .slice()
      .sort(
        (a, b) =>
          Number(b instanceof TFolder) - Number(a instanceof TFolder) ||
          a.name.localeCompare(b.name)
      );
    if (!entries.length) this.contentEl.createEl('p', { text: t('This folder is empty.') });
    for (const entry of entries) {
      const row = new Setting(this.contentEl);
      const button = row.nameEl.createEl('button', { cls: 'clickable-icon' });
      setIcon(button.createSpan(), entry instanceof TFolder ? 'folder' : 'file');
      button.createSpan({ text: entry.name });
      button.onclick = () => this.openEntry(entry);
    }
  }

  private async openEntry(entry: TFolder['children'][number]) {
    if (entry instanceof TFolder) return this.showFolder(entry);
    if (!(entry instanceof TFile)) return;
    try {
      const app = this.app as App & {
        viewRegistry?: { getTypeByExtension(extension: string): string | undefined };
        openWithDefaultApp?: (path: string) => Promise<void>;
      };
      if (
        app.viewRegistry &&
        !app.viewRegistry.getTypeByExtension(entry.extension) &&
        app.openWithDefaultApp
      ) {
        await app.openWithDefaultApp(entry.path);
      } else {
        await app.workspace.getLeaf('tab').openFile(entry);
      }
      this.close();
    } catch {
      new Notice(t('Unable to open file') + '\n' + entry.path);
    }
  }

  onClose() {
    this.contentEl.empty();
  }
}

export class NewProjectFolder extends Modal {
  private saving = false;
  constructor(
    app: App,
    private parent: TFolder,
    private done: (folder: TFolder) => void
  ) {
    super(app);
  }
  onOpen() {
    this.titleEl.setText(t('New project folder'));
    const target = new Setting(this.contentEl).setName(this.parent.path);
    target.addButton((b) =>
      b.setButtonText(t('Choose parent folder')).onClick(() =>
        new FolderPicker(
          this.app,
          (folder) => {
            this.parent = folder;
            target.setName(folder.path);
          },
          true
        ).open()
      )
    );
    let name = '';
    const status = this.contentEl.createEl('p');
    const submit = async () => {
      if (this.saving) return;
      const value = name.trim();
      if (
        !value ||
        /[<>:"/\\|?*\p{Cc}]/u.test(value) ||
        value.startsWith('.') ||
        /[. ]$/.test(value)
      ) {
        status.setText(t('Enter a valid folder name.'));
        return;
      }
      this.saving = true;
      try {
        const path = this.parent.isRoot() ? value : this.parent.path + '/' + value;
        const existing = this.app.vault.getAbstractFileByPath(path);
        if (existing) {
          status.setText(t('This name already exists.'));
          if (existing instanceof TFolder) {
            const bind = status.createEl('button', { text: t('Bind existing folder') });
            bind.onclick = () => {
              this.close();
              this.done(existing);
            };
          }
          return;
        }
        const folder = await this.app.vault.createFolder(path);
        this.close();
        this.done(folder);
      } catch (err) {
        status.setText(String(err));
      } finally {
        this.saving = false;
      }
    };
    new Setting(this.contentEl).setName(t('Folder name')).addText((input) => {
      input.onChange((value) => {
        name = value;
        status.empty();
      });
      input.inputEl.onkeydown = (event) => {
        if (event.key === 'Enter' && !event.isComposing) void submit();
      };
      input.inputEl.focus();
    });
    new Setting(this.contentEl).addButton((b) =>
      b.setButtonText(t('Create')).setCta().onClick(submit)
    );
  }
}
