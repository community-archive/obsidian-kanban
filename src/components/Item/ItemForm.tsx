import { EditorView } from '@codemirror/view';
import update from 'immutability-helper';
import { Dispatch, StateUpdater, useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import useOnclickOutside from 'react-cool-onclickoutside';
import { appendEntities, prependEntities } from 'src/dnd/util/data';
import { t } from 'src/lang/helpers';
import { getTaskStatusDone } from 'src/parsers/helpers/inlineMetadata';

import { MarkdownEditor, allowNewLine } from '../Editor/MarkdownEditor';
import { getDropAction } from '../Editor/helpers';
import { KanbanContext } from '../context';
import { c, getCardTemplateContent } from '../helpers';
import { EditState, EditingState, Item, Lane, isEditing } from '../types';

interface ItemFormProps {
  addItems: (items: Item[]) => void;
  lane: Lane;
  editState: EditState;
  setEditState: Dispatch<StateUpdater<EditState>>;
  hideButton?: boolean;
}

export function ItemForm({ addItems, lane, editState, setEditState, hideButton }: ItemFormProps) {
  const { stateManager } = useContext(KanbanContext);
  const editorRef = useRef<EditorView>();

  const cardTemplateSetting = stateManager.useSetting('new-card-templates');
  const cardTemplates = useMemo(
    () =>
      (Array.isArray(cardTemplateSetting) ? cardTemplateSetting : []).filter(
        (p): p is string => typeof p === 'string' && p.endsWith('.md')
      ),
    [cardTemplateSetting]
  );

  const editing = isEditing(editState);
  const prevEditing = useRef(false);
  const hasPicked = useRef(false);
  const pendingSubmits = useRef(new Set<object>());
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');

  // CM keymap callbacks (onEnter/onSubmit) are bound once per EditorView
  // mount — they read state through refs, not render closures
  const selectedTemplateRef = useRef(selectedTemplate);
  selectedTemplateRef.current = selectedTemplate;
  const addItemsRef = useRef(addItems);
  addItemsRef.current = addItems;

  useEffect(() => {
    if (editing && !prevEditing.current) {
      setSelectedTemplate(cardTemplates[0] ?? '');
      pendingSubmits.current.clear();
      hasPicked.current = false;
    } else if (editing) {
      setSelectedTemplate((sel) => {
        const keep = hasPicked.current && (sel === '' || cardTemplates.includes(sel));
        return keep ? sel : cardTemplates[0] ?? '';
      });
    }
    prevEditing.current = editing;
  }, [editing, cardTemplates]);

  const clear = () => setEditState(EditingState.cancel);
  const clickOutsideRef = useOnclickOutside(clear, {
    ignoreClass: [c('ignore-click-outside'), 'mobile-toolbar', 'suggestion-container'],
  });

  const clearEditor = () => {
    const cm = editorRef.current;
    if (cm) {
      cm.dispatch({
        changes: {
          from: 0,
          to: cm.state.doc.length,
          insert: '',
        },
      });
    }
  };

  const createItem = (title: string) => {
    if (pendingSubmits.current.size > 0) {
      return;
    }

    const templatePath = selectedTemplateRef.current;

    if (!templatePath) {
      addItemsRef.current([stateManager.getNewItem(title, ' ')]);
      clearEditor();
      return;
    }

    const submitId = {};
    pendingSubmits.current.add(submitId);
    clearEditor();

    const laneId = lane.id;

    getCardTemplateContent(stateManager, templatePath, title)
      .then((content) => {
        if (stateManager.viewSet.size === 0) {
          console.error(`Card template submit dropped: no active kanban view (${templatePath})`);
          return;
        }

        const item = stateManager.getNewItem(content ?? title, ' ');

        stateManager.setState((board) => {
          const laneIndex = board.children.findIndex((l) => l.id === laneId);

          if (laneIndex === -1) {
            console.error(`Card template submit dropped: lane no longer exists (${laneId})`);
            return board;
          }

          const targetLane = board.children[laneIndex];
          const shouldMarkItemsComplete = !!targetLane.data.shouldMarkItemsComplete;
          const insertionMethod = stateManager.getSetting('new-card-insertion-method');
          const shouldPrepend =
            insertionMethod === 'prepend' || insertionMethod === 'prepend-compact';

          const stamped = update(item, {
            data: {
              checked: { $set: shouldMarkItemsComplete },
              checkChar: { $set: shouldMarkItemsComplete ? getTaskStatusDone() : ' ' },
            },
          });

          const destination = [laneIndex, targetLane.children.length - 1];

          return shouldPrepend
            ? prependEntities(board, destination, [stamped])
            : appendEntities(board, destination, [stamped]);
        });
      })
      .catch((e) => {
        console.error(`Card template submit failed (${templatePath})`, e);
      })
      .finally(() => {
        pendingSubmits.current.delete(submitId);
      });
  };

  if (isEditing(editState)) {
    return (
      <div className={c('item-form')} ref={clickOutsideRef}>
        {cardTemplates.length > 0 && (
          <select
            className={c('item-template-select')}
            value={selectedTemplate}
            onChange={(e) => {
              hasPicked.current = true;
              setSelectedTemplate((e.target as HTMLSelectElement).value);
            }}
            aria-label={t('Card template')}
          >
            {cardTemplates.map((path) => (
              <option key={path} value={path} title={path}>
                {path.split('/').last().replace(/\.md$/, '')}
              </option>
            ))}
            <option value="">{t('No template')}</option>
          </select>
        )}
        <div className={c('item-input-wrapper')}>
          <MarkdownEditor
            editorRef={editorRef}
            editState={{ x: 0, y: 0 }}
            className={c('item-input')}
            placeholder={t('Card title...')}
            onEnter={(cm, mod, shift) => {
              if (!allowNewLine(stateManager, mod, shift)) {
                createItem(cm.state.doc.toString());
                return true;
              }
            }}
            onSubmit={(cm) => {
              createItem(cm.state.doc.toString());
            }}
            onEscape={clear}
          />
        </div>
      </div>
    );
  }

  if (hideButton) return null;

  return (
    <div className={c('item-button-wrapper')}>
      <button
        className={c('new-item-button')}
        onClick={() => setEditState({ x: 0, y: 0 })}
        onDragOver={(e) => {
          if (getDropAction(stateManager, e.dataTransfer)) {
            setEditState({ x: 0, y: 0 });
          }
        }}
      >
        <span className={c('item-button-plus')}>+</span> {t('Add a card')}
      </button>
    </div>
  );
}
