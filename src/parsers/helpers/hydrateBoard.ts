import { moment } from 'obsidian';
import { StateManager } from 'src/StateManager';
import { c, escapeRegExpStr, getDateColorFn } from 'src/components/helpers';
import { Board, DataTypes, DateColor, Item, Lane } from 'src/components/types';
import { Path } from 'src/dnd/types';
import { getEntityFromPath } from 'src/dnd/util/data';
import { escapeHtml, escapeHtmlAttribute } from 'src/helpers/htmlEscape';
import { Op } from 'src/helpers/patch';

import { getSearchValue } from '../common';

export function hydrateLane(stateManager: StateManager, lane: Lane) {
  return lane;
}

export function preprocessTitle(stateManager: StateManager, title: string) {
  const getDateColor = getDateColorFn(stateManager.getSetting('date-colors'));
  const dateTrigger = stateManager.getSetting('date-trigger');
  const dateFormat = stateManager.getSetting('date-format');
  const dateDisplayFormat = stateManager.getSetting('date-display-format');
  const timeTrigger = stateManager.getSetting('time-trigger');
  const timeFormat = stateManager.getSetting('time-format');

  const { app } = stateManager;

  let date: moment.Moment;
  let dateColor: DateColor;
  const getWrapperStyles = (baseClass: string) => {
    let wrapperClass = baseClass;
    const properties: string[] = [];

    if (dateColor) {
      if (dateColor.color) {
        properties.push(`--date-color: ${dateColor.color}`);
      }
      if (dateColor.backgroundColor) {
        wrapperClass += ' has-background';
        properties.push(`--date-background-color: ${dateColor.backgroundColor}`);
      }
    }

    return {
      wrapperClass,
      wrapperStyle: properties.length ? ` style="${escapeHtmlAttribute(properties.join('; '))};"` : '',
    };
  };

  const renderLinkedDate = (space: string, content: string, parsed: moment.Moment) => {
    const linkPath = app.metadataCache.getFirstLinkpathDest(content, stateManager.file.path);
    const href = escapeHtmlAttribute(linkPath?.path ?? content);
    const display = escapeHtml(parsed.format(dateDisplayFormat));
    const isoDate = escapeHtmlAttribute(date.toISOString());
    const { wrapperClass, wrapperStyle } = getWrapperStyles(c('preview-date-wrapper'));

    return `${space}<span data-date="${isoDate}" class="${wrapperClass} ${c('date')} ${c('preview-date-link')}"${wrapperStyle}><a class="${c('preview-date')} internal-link" data-href="${href}" href="${href}" target="_blank" rel="noopener">${display}</a></span>`;
  };

  title = title.replace(
    new RegExp(`(^|\\s)${escapeRegExpStr(dateTrigger)}\\[\\[([^\\]]+)\\]\\]`, 'g'),
    (match, space, content) => {
      const parsed = moment(content, dateFormat);
      if (!parsed.isValid()) return match;
      date = parsed;
      if (!dateColor) dateColor = getDateColor(parsed);
      return renderLinkedDate(space, content, parsed);
    }
  );
  title = title.replace(
    new RegExp(`(^|\\s)${escapeRegExpStr(dateTrigger)}\\[([^\\]]+)\\]\\((?:<[^>]+>|[^)]+)\\)`, 'g'),
    (match, space, content) => {
      const parsed = moment(content, dateFormat);
      if (!parsed.isValid()) return match;
      date = parsed;
      if (!dateColor) dateColor = getDateColor(parsed);
      return renderLinkedDate(space, content, parsed);
    }
  );
  title = title.replace(
    new RegExp(`(^|\\s)${escapeRegExpStr(dateTrigger)}{([^}]+)}`, 'g'),
    (match, space, content) => {
      const parsed = moment(content, dateFormat);
      if (!parsed.isValid()) return match;
      date = parsed;
      if (!dateColor) dateColor = getDateColor(parsed);
      const { wrapperClass, wrapperStyle } = getWrapperStyles(c('preview-date-wrapper'));
      return `${space}<span data-date="${escapeHtmlAttribute(date.toISOString())}" class="${wrapperClass} ${c('date')}"${wrapperStyle}><span class="${c('preview-date')} ${c('item-metadata-date')}">${escapeHtml(parsed.format(dateDisplayFormat))}</span></span>`;
    }
  );

  title = title.replace(
    new RegExp(`(^|\\s)${escapeRegExpStr(timeTrigger)}{([^}]+)}`, 'g'),
    (match, space, content) => {
      const parsed = moment(content, timeFormat);
      if (!parsed.isValid()) return match;

      if (!date) {
        date = parsed;
        date.year(1970);
      } else {
        date.hour(parsed.hour());
        date.minute(parsed.minute());
        date.second(parsed.second());
      }

      const { wrapperClass, wrapperStyle } = getWrapperStyles(c('preview-time-wrapper'));
      return `${space}<span data-date="${escapeHtmlAttribute(date.toISOString())}" class="${wrapperClass} ${c('date')}"${wrapperStyle}><span class="${c('preview-time')} ${c('item-metadata-time')}">${escapeHtml(parsed.format(timeFormat))}</span></span>`;
    }
  );

  return title;
}

export function hydrateItem(stateManager: StateManager, item: Item) {
  const metadata = item.data.metadata;
  const { dateStr, timeStr, fileAccessor } = metadata;

  metadata.date = dateStr
    ? moment(dateStr, stateManager.getSetting('date-format'))
    : undefined;
  metadata.time = undefined;

  if (timeStr) {
    let time = moment(timeStr, stateManager.getSetting('time-format'));

    if (metadata.date) {
      const date = metadata.date;

      date.hour(time.hour());
      date.minute(time.minute());
      date.second(time.second());

      time = date.clone();
    }

    metadata.time = time;
  }

  metadata.file = fileAccessor
    ? stateManager.app.metadataCache.getFirstLinkpathDest(
        fileAccessor.target,
        stateManager.file.path
      )
    : undefined;

  item.data.titleSearch = getSearchValue(item, stateManager);

  return item;
}

export function hydrateBoard(stateManager: StateManager, board: Board): Board {
  try {
    board.children.map((lane) => {
      hydrateLane(stateManager, lane);
      lane.children.map((item) => {
        return hydrateItem(stateManager, item);
      });
    });
  } catch (e) {
    stateManager.setError(e);
    throw e;
  }

  return board;
}

const hydrationSegments = ['fileAccessor', 'fileMetadata', 'fileMetadataOrder'];
const hydrationPostfixes: Array<string | RegExp> = [
  'title',
  'titleRaw',
  'dateStr',
  'timeStr',
  'titleSearchRaw',
  /\d$/,
];

function opAffectsHydration(op: Op) {
  if (op.path[0] !== 'children') return false;

  if (op.path.some((segment) => hydrationSegments.includes(segment as string))) {
    return true;
  }

  if (op.op !== 'add' && op.op !== 'replace') return false;

  const last = String(op.path.last());

  return hydrationPostfixes.some((postfix) =>
    typeof postfix === 'string' ? last.endsWith(postfix) : postfix.test(last)
  );
}

export function hydratePostOp(stateManager: StateManager, board: Board, ops: Op[]): Board {
  const seen: Record<string, boolean> = {};
  const toHydrate = ops.reduce((paths, op) => {
    if (!opAffectsHydration(op)) {
      return paths;
    }

    const path = op.path.reduce((path, segment) => {
      if (typeof segment === 'number') {
        path.push(segment);
      }

      return path;
    }, [] as Path);

    const key = path.join(',');

    if (!seen[key]) {
      seen[key] = true;
      paths.push(path);
    }

    return paths;
  }, [] as Path[]);

  toHydrate.map((path) => {
    const entity = getEntityFromPath(board, path);

    if (entity.type === DataTypes.Lane) {
      entity.children.forEach((child: Item) => hydrateItem(stateManager, child));
      return hydrateLane(stateManager, entity);
    }

    if (entity.type === DataTypes.Item) {
      return hydrateItem(stateManager, entity);
    }
  });

  return board;
}
