// Читает и записывает срок Tasks в первой строке карточки.
import { moment } from 'obsidian';
import { escapeRegExpStr } from 'src/components/helpers';

// Tasks Emoji хранит дату в ISO-формате, независимо от формата отображения Kanban.
export const tasksDueDateFormat = 'YYYY-MM-DD';
export const tasksDueDatePattern = /(?:^|[ \t])([📅📆🗓]\uFE0F? *(\d{4}-\d{2}-\d{2}))(?=$|[ \t])/u;

export function findTasksDueDate(title: string) {
  return tasksDueDatePattern.exec(title.split(/\r?\n/, 1)[0]);
}

// При редактировании заменяем прежний срок, включая старую дату Kanban, и сохраняем тело карточки.
export function editTasksDueDate(title: string, dateTrigger: string, date?: Date) {
  const firstLine = title.split(/\r?\n/, 1)[0];
  // Старый формат мог содержать дату в скобках или ссылку на ежедневную заметку.
  const legacyDatePattern = new RegExp(
    '(^|[ \\t]+)' +
      escapeRegExpStr(dateTrigger) +
      '(?:\\{[^}]+\\}|\\[\\[[^\\]]+\\]\\]|\\[[^\\]]+\\]\\([^)]+\\))',
    'g'
  );
  // Глобальный поиск убирает дубли, а якорь Obsidian остаётся в самом конце строки.
  const allDueDates = new RegExp(tasksDueDatePattern.source, 'gu');
  const cleaned = firstLine.replace(legacyDatePattern, '').replace(allDueDates, '').trimEnd();
  if (!date) return cleaned + title.slice(firstLine.length);

  const blockId = /[ \t]+\^[\w-]+$/.exec(cleaned);
  const task = blockId ? cleaned.slice(0, blockId.index).trimEnd() : cleaned;
  const due = '📅 ' + moment(date).locale('en').format(tasksDueDateFormat);
  return (
    [task, due].filter(Boolean).join(' ') + (blockId?.[0] ?? '') + title.slice(firstLine.length)
  );
}
