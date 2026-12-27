import update from 'immutability-helper';

import { Board, Item, Lane, LaneSort, TagSort } from '../components/types';
import { defaultSort } from './util';

const stripHash = (tag: string) => tag.replace(/^#/, '');

/**
 * Position of the first configured tag found in `tags`, or -1. Card tags always start with "#", but
 * the tag sort setting accepts tags typed with or without it.
 */
export function getTagSortIndex(tags: string[], tagSortOrder: TagSort[] | undefined) {
  const names = tags.map(stripHash);
  return tagSortOrder?.findIndex((sort) => names.includes(stripHash(sort.tag))) ?? -1;
}

/**
 * Compares two cards by tag: cards matching the configured tag order come first (in that order),
 * then other tagged cards alphabetically, then untagged cards.
 */
export function getTagComparator(tagSortOrder: TagSort[] | undefined, desc: boolean = false) {
  return (a: Item, b: Item): number => {
    const tagsA = a.data.metadata.tags;
    const tagsB = b.data.metadata.tags;

    if (!tagsA?.length && !tagsB?.length) return 0;
    if (!tagsA?.length) return 1;
    if (!tagsB?.length) return -1;

    const aSortOrder = getTagSortIndex(tagsA, tagSortOrder);
    const bSortOrder = getTagSortIndex(tagsB, tagSortOrder);

    if (aSortOrder > -1 && bSortOrder < 0) return desc ? 1 : -1;
    if (bSortOrder > -1 && aSortOrder < 0) return desc ? -1 : 1;
    if (aSortOrder > -1 && bSortOrder > -1) {
      return desc ? bSortOrder - aSortOrder : aSortOrder - bSortOrder;
    }

    if (desc) return defaultSort(tagsB.join(''), tagsA.join(''));
    return defaultSort(tagsA.join(''), tagsB.join(''));
  };
}

// Compares content rather than references, since moving a list clones its cards
function didCardsChange(oldLane: Lane, newLane: Lane) {
  if (oldLane.children === newLane.children) return false;
  if (oldLane.children.length !== newLane.children.length) return true;

  return newLane.children.some((item, i) => {
    const oldItem = oldLane.children[i];
    return item.id !== oldItem.id || item.data.titleRaw !== oldItem.data.titleRaw;
  });
}

/**
 * Sorts by tag every list whose cards differ between `oldBoard` and `newBoard` (added, moved,
 * reordered or edited). The sort is stable, so cards with equal tags keep their manual order.
 *
 * Two changes are left alone until the list changes again:
 * - "Insert card before/after" adds a blank card, which should stay in place while it is filled in
 * - An explicit sort from the list menu
 */
export function autoSortLanes(
  oldBoard: Board,
  newBoard: Board,
  tagSortOrder: TagSort[] | undefined
): Board {
  if (oldBoard.children === newBoard.children) return newBoard;

  const oldLanes = new Map(oldBoard.children.map((lane) => [lane.id, lane]));
  let didSort = false;

  const lanes = newBoard.children.map((lane) => {
    const oldLane = oldLanes.get(lane.id);
    if (!oldLane || !didCardsChange(oldLane, lane)) return lane;

    const { sorted } = lane.data;
    if (sorted !== undefined && sorted !== oldLane.data.sorted) return lane;

    const oldIds = new Set(oldLane.children.map((item) => item.id));
    if (lane.children.some((item) => !item.data.titleRaw.trim() && !oldIds.has(item.id))) {
      return lane;
    }

    didSort = true;
    return update(lane, {
      children: { $set: lane.children.slice().sort(getTagComparator(tagSortOrder)) },
      data: { sorted: { $set: LaneSort.TagsAsc } },
    });
  });

  return didSort ? update(newBoard, { children: { $set: lanes } }) : newBoard;
}
