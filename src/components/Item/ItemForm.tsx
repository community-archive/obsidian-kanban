import { EditorView } from '@codemirror/view';
import { Dispatch, StateUpdater, useContext, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import useOnclickOutside from 'react-cool-onclickoutside';
import { t } from 'src/lang/helpers';

import { MarkdownEditor, allowNewLine } from '../Editor/MarkdownEditor';
import { getDropAction } from '../Editor/helpers';
import { KanbanContext } from '../context';
import { c } from '../helpers';
import { EditState, EditingState, Item, isEditing } from '../types';

interface ItemFormProps {
  addItems: (items: Item[]) => void;
  editState: EditState;
  setEditState: Dispatch<StateUpdater<EditState>>;
  hideButton?: boolean;
}

export function ItemForm({ addItems, editState, setEditState, hideButton }: ItemFormProps) {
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
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');

  useEffect(() => {
    if (editing && !prevEditing.current) {
      setSelectedTemplate(cardTemplates[0] ?? '');
    }
    prevEditing.current = editing;
  }, [editing, cardTemplates]);

  const clear = () => setEditState(EditingState.cancel);
  const clickOutsideRef = useOnclickOutside(clear, {
    ignoreClass: [c('ignore-click-outside'), 'mobile-toolbar', 'suggestion-container'],
  });

  const createItem = (title: string) => {
    addItems([stateManager.getNewItem(title, ' ')]);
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

  if (isEditing(editState)) {
    return (
      <div className={c('item-form')} ref={clickOutsideRef}>
        {cardTemplates.length > 0 && (
          <select
            className={c('item-template-select')}
            value={selectedTemplate}
            onChange={(e) => setSelectedTemplate((e.target as HTMLSelectElement).value)}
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
