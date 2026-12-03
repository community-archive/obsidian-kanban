import classcat from 'classcat';
import { ComponentChildren } from 'preact';
import { useContext } from 'preact/hooks';
import { KanbanContext } from 'src/components/context';
import { c } from 'src/components/helpers';

import { useStoredScrollState } from './ScrollStateContext';
import { Scrollable } from './Scrollable';

interface ScrollContainerProps {
  children?: ComponentChildren;
  className?: string;
  triggerTypes: string[];
  isStatic?: boolean;
  id: string;
  index?: number;
  /** Stable key (unique within a board) used to remember the scroll position across reloads. */
  scrollKey?: string;
}

export function ScrollContainer({
  className,
  children,
  triggerTypes,
  isStatic,
  id,
  index,
  scrollKey,
}: ScrollContainerProps) {
  const path = useContext(KanbanContext)?.stateManager?.file?.path;
  const { setRef, scrollRef } = useStoredScrollState(
    id,
    index,
    path && scrollKey ? `${path}|${scrollKey}` : undefined
  );

  return (
    <div ref={setRef} className={classcat([className, c('scroll-container')])}>
      {isStatic ? (
        children
      ) : (
        <Scrollable scrollRef={scrollRef} triggerTypes={triggerTypes}>
          {children}
        </Scrollable>
      )}
    </div>
  );
}
