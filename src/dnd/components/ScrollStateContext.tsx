import Preact from 'preact/compat';

import { ScrollStateManager } from '../managers/ScrollStateManager';
import { CoordinateShift, WithChildren } from '../types';
import { rafThrottle } from '../util/animation';
import { getPersistedScroll, setPersistedScroll } from '../util/persistedScroll';
import { ScopeIdContext, ScrollStateContext } from './context';

export function DndScrollState({ children }: WithChildren) {
  const manager = Preact.useMemo(() => {
    return new ScrollStateManager();
  }, []);

  return <ScrollStateContext.Provider value={manager}>{children}</ScrollStateContext.Provider>;
}

/**
 * Keep scrolling programmatically until the content is tall/wide enough to reach the target
 * (the board may still be rendering), giving up after a while or as soon as the user scrolls.
 */
function restoreScroll(el: HTMLElement, target: CoordinateShift) {
  if (el.dataset.restoringScroll || (el.scrollLeft === target.x && el.scrollTop === target.y)) return;

  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const start = Date.now();
  const stop = () => {
    delete el.dataset.restoringScroll;
    events.forEach((e) => el.removeEventListener(e, stop));
  };

  el.dataset.restoringScroll = 'true';
  events.forEach((e) => el.addEventListener(e, stop, { passive: true }));

  const step = () => {
    if (!el.dataset.restoringScroll) return;

    el.scrollLeft = target.x;
    el.scrollTop = target.y;

    if (el.scrollLeft === target.x && el.scrollTop === target.y) return stop();
    if (Date.now() - start > 1500) return stop();

    el.win.requestAnimationFrame(step);
  };

  el.win.requestAnimationFrame(step);
}

/**
 * @param persistKey optional stable key; when given the position is also remembered across view reloads
 */
export function useStoredScrollState(
  id: string,
  index: number | undefined,
  persistKey?: string
) {
  const scopeId = Preact.useContext(ScopeIdContext);
  const scrollRef = Preact.useRef<HTMLDivElement>(null);
  const scrollStateManager = Preact.useContext(ScrollStateContext);

  const setRef = (el: HTMLDivElement) => {
    scrollRef.current = el;

    if (scrollRef.current && persistKey) {
      const state = getPersistedScroll(persistKey);

      if (state && (state.x !== 0 || state.y !== 0)) restoreScroll(el, state);
    } else if (scrollRef.current) {
      el.win.requestAnimationFrame(() => {
        const state = scrollStateManager.getScrollState(id);

        if (state && (state.x !== 0 || state.y !== 0)) {
          scrollRef.current.scrollLeft = state.x;
          scrollRef.current.scrollTop = state.y;
        }
      });
    }
  };

  Preact.useEffect(() => {
    const el = scrollRef.current;

    if (!el) return;

    const onScroll = rafThrottle(el.win, (e: Event) => {
      const target = e.target as HTMLElement;

      if (persistKey) {
        if (!target.dataset.restoringScroll) {
          setPersistedScroll(persistKey, { x: target.scrollLeft, y: target.scrollTop });
        }
        return;
      }

      scrollStateManager.setScrollState(scopeId, id, {
        x: target.scrollLeft,
        y: target.scrollTop,
      });
    });

    el.addEventListener('scroll', onScroll);

    return () => {
      el.removeEventListener('scroll', onScroll);
    };
  }, [scrollStateManager, id, index, persistKey]);

  return { setRef, scrollRef };
}
