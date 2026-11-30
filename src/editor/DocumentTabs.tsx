import { useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import { Plus, MoreHorizontal, FileText, ChevronDown, ChevronRight } from 'lucide-react';
import { Modal } from '../components/Modal';
import { tabDepth, type DocumentTab } from '../shared/tabs';

export function DocumentTabs({
  editor,
  tabs,
  activeId,
  expandedId,
  onToggleExpanded,
  onSelect,
  onAdd,
  onRename,
  onDuplicate,
  onDelete,
}: {
  editor: Editor;
  tabs: DocumentTab[];
  activeId: string;
  expandedId: string | null;
  onToggleExpanded: (id: string | null) => void;
  onSelect: (id: string) => void;
  onAdd: (parentId: string | null) => void;
  onRename: (id: string, title: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [rename, setRename] = useState<DocumentTab | null>(null);
  const [title, setTitle] = useState('');
  const [inlineRenameId, setInlineRenameId] = useState<string | null>(null);
  const [inlineTitle, setInlineTitle] = useState('');

  function finishInlineRename(tab: DocumentTab) {
    const value = inlineTitle.trim();
    if (value && value !== tab.title) onRename(tab.id, value);
    setInlineRenameId(null);
  }

  const orderedTabs: DocumentTab[] = [];
  const visit = (parentId: string | null) => {
    for (const tab of tabs.filter((t) => t.parentId === parentId)) {
      orderedTabs.push(tab);
      visit(tab.id);
    }
  };
  visit(null);

  const headings = useEditorState({
    editor,
    selector: ({ editor }) => {
      const rows: { text: string; level: number; pos: number }[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading')
          rows.push({ text: node.textContent, level: node.attrs.level, pos });
      });
      return rows;
    },
  });

  return (
    <aside className="document-outline" id="document-outline" aria-label="Plan du document">
      <div className="outline-heading">
        <h2>Onglets</h2>
        <button className="icon-button" aria-label="Ajouter un onglet" onClick={() => onAdd(null)}>
          <Plus size={17} />
        </button>
      </div>
      <div className="document-tabs-list" role="navigation" aria-label="Onglets du document">
        {orderedTabs.map((tab) => {
          const active = tab.id === activeId;
          const expanded = active && expandedId === tab.id;
          return (
            <div
              key={tab.id}
              className="document-tab-item"
              style={{ '--tab-depth': tabDepth(tabs, tab.id) } as React.CSSProperties}
            >
              <div className={`tab-title-row ${active ? 'active' : ''}`}>
                {inlineRenameId === tab.id ? (
                  <input
                    autoFocus
                    className="tab-inline-rename"
                    aria-label={`Renommer l’onglet ${tab.title}`}
                    maxLength={100}
                    value={inlineTitle}
                    onChange={(event) => setInlineTitle(event.target.value)}
                    onFocus={(event) => event.target.select()}
                    onBlur={() => finishInlineRename(tab)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        event.currentTarget.blur();
                      }
                      if (event.key === 'Escape') {
                        event.preventDefault();
                        setInlineRenameId(null);
                      }
                    }}
                  />
                ) : (
                  <>
                    <button
                      type="button"
                      className="tab-expand"
                      aria-label={`${expanded ? 'Replier' : 'Déplier'} les titres de l’onglet ${tab.title}`}
                      aria-expanded={expanded}
                      onClick={() => {
                        onToggleExpanded(expanded ? null : tab.id);
                        if (!active) onSelect(tab.id);
                      }}
                    >
                      {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    </button>
                    <button
                      type="button"
                      className="tab-select"
                      aria-current={active ? 'page' : undefined}
                      title="Double-cliquer pour renommer"
                      onClick={() => {
                        if (!active) {
                          onToggleExpanded(null);
                          onSelect(tab.id);
                        }
                      }}
                      onDoubleClick={() => {
                        setInlineTitle(tab.title);
                        setInlineRenameId(tab.id);
                      }}
                    >
                      <FileText size={14} />
                      <span>{tab.title}</span>
                    </button>
                  </>
                )}
                <details className="menu">
                  <summary aria-label={`Options de l’onglet ${tab.title}`}>
                    <MoreHorizontal size={16} />
                  </summary>
                  <div className="menu-popover">
                    <button
                      onClick={() => {
                        setRename(tab);
                        setTitle(tab.title);
                      }}
                    >
                      Renommer
                    </button>
                    <button disabled={tabDepth(tabs, tab.id) >= 2} onClick={() => onAdd(tab.id)}>
                      Ajouter un sous-onglet
                    </button>
                    <button onClick={() => onDuplicate(tab.id)}>Dupliquer</button>
                    <button
                      className="danger-text"
                      disabled={tabs.length === 1}
                      onClick={() => onDelete(tab.id)}
                    >
                      Supprimer l’onglet
                    </button>
                  </div>
                </details>
              </div>
              {expanded && (
                <nav className="tab-headings" aria-label="Titres de l’onglet actif">
                  {headings.length ? (
                    headings.map((h) => (
                      <button
                        key={h.pos}
                        style={{ paddingLeft: 8 + (h.level - 1) * 10 }}
                        onClick={() =>
                          editor
                            .chain()
                            .focus()
                            .setTextSelection(h.pos + 1)
                            .scrollIntoView()
                            .run()
                        }
                      >
                        {h.text || 'Titre sans texte'}
                      </button>
                    ))
                  ) : (
                    <p>
                      Vos titres apparaîtront ici.
                      <br />
                      Utilisez les styles Titre 1, 2 et 3 pour structurer vos idées.
                    </p>
                  )}
                </nav>
              )}
            </div>
          );
        })}
      </div>
      {rename && (
        <Modal title="Renommer l’onglet" onClose={() => setRename(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              onRename(rename.id, title.trim());
              setRename(null);
            }}
          >
            <label>
              Nom de l’onglet
              <input
                autoFocus
                required
                maxLength={100}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="button" onClick={() => setRename(null)}>
                Annuler
              </button>
              <button className="button primary" type="submit">
                Enregistrer
              </button>
            </div>
          </form>
        </Modal>
      )}
    </aside>
  );
}
