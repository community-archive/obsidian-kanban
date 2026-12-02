import classcat from 'classcat';
import Choices, { Choices as IChoices } from 'choices.js';
import update from 'immutability-helper';
import { App } from 'obsidian';
import { JSX, createPortal, render, unmountComponentAtNode } from 'preact/compat';
import { Dispatch, StateUpdater, useContext, useEffect, useRef, useState } from 'preact/hooks';

import { Icon } from '../components/Icon/Icon';
import { c, generateInstanceId, noop } from '../components/helpers';
import {
  CardTemplateSetting,
  CardTemplateSettingTemplate,
  DataTypes,
} from '../components/types';
import { DndContext } from '../dnd/components/DndContext';
import { DragOverlay } from '../dnd/components/DragOverlay';
import { Droppable } from '../dnd/components/Droppable';
import { DndScope } from '../dnd/components/Scope';
import { SortPlaceholder } from '../dnd/components/SortPlaceholder';
import { Sortable } from '../dnd/components/Sortable';
import { DndManagerContext } from '../dnd/components/context';
import { useDragHandle } from '../dnd/managers/DragManager';
import { Entity } from '../dnd/types';
import { getParentBodyElement, getParentWindow } from '../dnd/util/getWindow';
import { t } from '../lang/helpers';

interface ItemProps {
  templateIndex: number;
  isStatic?: boolean;
  template: CardTemplateSetting;
  choices: IChoices.Choice[];
  deleteTemplate: () => void;
  updateTemplate: (path: string) => void;
}

interface CardTemplateSettingsProps {
  app: App;
  templates: CardTemplateSetting[];
  scrollEl: HTMLElement;
  onChange(templates: CardTemplateSetting[]): void;
  portalContainer: HTMLElement;
}

interface UseKeyModifiersParams {
  onChange(templates: CardTemplateSetting[]): void;
  templates: CardTemplateSetting[];
  setTemplates: Dispatch<StateUpdater<CardTemplateSetting[]>>;
}

function FileSelect({ template, choices, updateTemplate }: Pick<ItemProps, 'template' | 'choices' | 'updateTemplate'>) {
  const selectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    const el = selectRef.current;
    if (!el) return;

    const list = template.data.path && !choices.some((c) => c.value === template.data.path)
      ? [
          {
            value: template.data.path,
            label: template.data.path,
            selected: false,
            disabled: false,
          },
          ...choices,
        ]
      : choices;

    const instance = new Choices(el, {
      placeholder: true,
      position: 'bottom' as 'auto',
      searchPlaceholderValue: t('Search...'),
      searchEnabled: list.length > 10,
      choices: list,
    });

    if (template.data.path) {
      instance.setChoiceByValue(template.data.path);
    }

    const onChange = (e: CustomEvent) => {
      updateTemplate(e.detail.value || '');
    };

    el.addEventListener('change', onChange);

    return () => {
      el.removeEventListener('change', onChange);
      instance.destroy();
    };
  }, []);

  return <select ref={selectRef} />;
}

function Item({ isStatic, templateIndex, template, choices, deleteTemplate, updateTemplate }: ItemProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const dragHandleRef = useRef<HTMLDivElement>(null);

  const bindHandle = useDragHandle(measureRef, dragHandleRef);

  const body = (
    <div className={c('setting-controls-wrapper')}>
      <div className={c('setting-input-wrapper')}>
        <div>
          {isStatic ? (
            <div>{choices.find((c) => c.value === template.data.path)?.label || template.data.path}</div>
          ) : (
            <FileSelect
              template={template}
              choices={choices}
              updateTemplate={updateTemplate}
            />
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div ref={measureRef} className={c('setting-item-wrapper')}>
      <div ref={elementRef} className={c('setting-item')}>
        {isStatic ? (
          body
        ) : (
          <Droppable
            elementRef={elementRef}
            measureRef={measureRef}
            id={template.id}
            index={templateIndex}
            data={template}
          >
            {body}
          </Droppable>
        )}
        <div className={c('setting-button-wrapper')}>
          <div className="clickable-icon" onClick={deleteTemplate} aria-label={t('Delete')}>
            <Icon name="lucide-trash-2" />
          </div>
          <div
            className="mobile-option-setting-drag-icon clickable-icon"
            aria-label={t('Drag to rearrange')}
            ref={bindHandle}
          >
            <Icon name="lucide-grip-horizontal" />
          </div>
        </div>
      </div>
    </div>
  );
}

function useKeyModifiers({ onChange, templates, setTemplates }: UseKeyModifiersParams) {
  const updateKeys = (templates: CardTemplateSetting[]) => {
    onChange(templates);
    setTemplates(templates);
  };

  return {
    updateTemplate: (i: number) => (path: string) => {
      updateKeys(
        update(templates, {
          [i]: {
            data: {
              path: {
                $set: path,
              },
            },
          },
        })
      );
    },

    deleteTemplate: (i: number) => () => {
      updateKeys(
        update(templates, {
          $splice: [[i, 1]],
        })
      );
    },

    newTemplate: () => {
      updateKeys(
        update(templates, {
          $push: [
            {
              ...CardTemplateSettingTemplate,
              id: generateInstanceId(),
              data: {
                path: '',
              },
            },
          ],
        })
      );
    },

    moveTemplate: (drag: Entity, drop: Entity) => {
      const dragPath = drag.getPath();
      const dropPath = drop.getPath();

      const dragIndex = dragPath[dragPath.length - 1];
      const dropIndex = dropPath[dropPath.length - 1];

      if (dragIndex === dropIndex) {
        return;
      }

      const clone = templates.slice();
      const [removed] = clone.splice(dragIndex, 1);
      clone.splice(dropIndex, 0, removed);

      updateKeys(clone);
    },
  };
}

const accepts = [DataTypes.CardTemplateSetting];

interface OverlayProps {
  templates: CardTemplateSetting[];
  choices: IChoices.Choice[];
  portalContainer: HTMLElement;
}

function Overlay({ templates, choices, portalContainer }: OverlayProps) {
  return createPortal(
    <DragOverlay>
      {(entity, styles) => {
        const path = entity.getPath();
        const index = path[0];
        const item = templates[index];

        return (
          <div
            className={classcat([c('drag-container'), c('card-template-input-wrapper')])}
            style={styles}
          >
            <Item
              template={item}
              templateIndex={index}
              choices={choices}
              updateTemplate={noop}
              deleteTemplate={noop}
              isStatic={true}
            />
          </div>
        );
      }}
    </DragOverlay>,
    portalContainer
  );
}

function RespondToScroll({ scrollEl }: { scrollEl: HTMLElement }): JSX.Element | null {
  const dndManager = useContext(DndManagerContext);

  useEffect(() => {
    let debounce = 0;

    const onScroll = () => {
      scrollEl.win.clearTimeout(debounce);
      debounce = scrollEl.win.setTimeout(() => {
        dndManager?.hitboxEntities.forEach((entity) => {
          entity.recalcInitial();
        });
      }, 100);
    };

    scrollEl.addEventListener('scroll', onScroll, {
      passive: true,
      capture: false,
    });

    return () => {
      scrollEl.removeEventListener('scroll', onScroll);
    };
  }, [scrollEl, dndManager]);

  return null;
}

function CardTemplateSettings(props: CardTemplateSettingsProps) {
  const [templates, setTemplates] = useState(props.templates);
  const win = getParentWindow(props.scrollEl);

  const [choices] = useState<IChoices.Choice[]>(() =>
    props.app.vault.getMarkdownFiles().map((f) => ({
      value: f.path,
      label: f.basename,
      selected: false,
      disabled: false,
    }))
  );

  const { updateTemplate, deleteTemplate, newTemplate, moveTemplate } = useKeyModifiers({
    onChange: props.onChange,
    templates,
    setTemplates,
  });

  return (
    <div className={c('card-template-input-wrapper')}>
      <div className="setting-item-info">
        <div className="setting-item-name">{t('Card templates')}</div>
        <div className="setting-item-description">
          {t('Template files that can be applied when creating new cards. Order sets the picker order; the first template is the default.')}
        </div>
      </div>
      <div>
        <DndContext win={win} onDrop={moveTemplate}>
          <RespondToScroll scrollEl={props.scrollEl} />
          <DndScope>
            <Sortable axis="vertical">
              {templates.map((k, i) => {
                return (
                  <Item
                    key={k.id}
                    template={k}
                    templateIndex={i}
                    choices={choices}
                    updateTemplate={updateTemplate(i)}
                    deleteTemplate={deleteTemplate(i)}
                  />
                );
              })}
              <SortPlaceholder accepts={accepts} index={templates.length} />
            </Sortable>
          </DndScope>
          <Overlay templates={templates} choices={choices} portalContainer={props.portalContainer} />
        </DndContext>
      </div>
      <div className={c('setting-key-input-wrapper')}>
        <button
          onClick={() => {
            newTemplate();
          }}
        >
          {t('Add template')}
        </button>
      </div>
    </div>
  );
}

export function renderCardTemplateSettings(
  app: App,
  containerEl: HTMLElement,
  scrollEl: HTMLElement,
  templates: CardTemplateSetting[],
  onChange: (key: CardTemplateSetting[]) => void
) {
  render(
    <CardTemplateSettings
      app={app}
      templates={templates}
      scrollEl={scrollEl}
      onChange={onChange}
      portalContainer={getParentBodyElement(containerEl)}
    />,
    containerEl
  );
}

export function cleanUpCardTemplateSettings(containerEl: HTMLElement) {
  unmountComponentAtNode(containerEl);
}
