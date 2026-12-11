import { useEffect, useMemo, useRef, useState } from 'react';
import { ImagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import { Entry, getAll, remove, save } from './db';

const today = () => new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD

function newEntry(): Entry {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    date: today(),
    title: '',
    symbol: '',
    side: '',
    outcome: '',
    notes: '',
    images: [],
    createdAt: now,
    updatedAt: now,
  };
}

function readImage(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function formatDate(d: string) {
  return new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function App() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [viewer, setViewer] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getAll().then((all) => {
      setEntries(all);
      setLoaded(true);
    });
  }, []);

  const sorted = useMemo(
    () => [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt),
    [entries],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((e) =>
      [e.title, e.symbol, e.notes, e.outcome, e.side].some((v) => v.toLowerCase().includes(q)),
    );
  }, [sorted, query]);

  const selected = entries.find((e) => e.id === selectedId) ?? null;

  function update(patch: Partial<Entry>) {
    if (!selected) return;
    const next = { ...selected, ...patch, updatedAt: Date.now() };
    setEntries((list) => list.map((e) => (e.id === next.id ? next : e)));
    save(next);
  }

  function create() {
    const e = newEntry();
    setEntries((list) => [e, ...list]);
    setSelectedId(e.id);
    save(e);
  }

  function del() {
    if (!selected || !confirm('Delete this entry?')) return;
    remove(selected.id);
    setEntries((list) => list.filter((e) => e.id !== selected.id));
    setSelectedId(null);
  }

  async function addImages(files: Blob[]) {
    if (!selected || files.length === 0) return;
    const urls = await Promise.all(files.map(readImage));
    update({ images: [...selected.images, ...urls] });
  }

  // Paste a screenshot anywhere while an entry is open.
  useEffect(() => {
    function onPaste(ev: ClipboardEvent) {
      if (!selected) return;
      const files = Array.from(ev.clipboardData?.items ?? [])
        .filter((i) => i.type.startsWith('image/'))
        .map((i) => i.getAsFile())
        .filter((f): f is File => !!f);
      if (files.length) {
        ev.preventDefault();
        addImages(files);
      }
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => ev.key === 'Escape' && setViewer(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className={`app ${selected ? 'editing' : ''}`}>
      <aside className="sidebar">
        <div className="sidebar-head">
          <h1>Trade Journal</h1>
          <button className="btn primary" onClick={create}>
            <Plus size={16} /> New
          </button>
        </div>
        <label className="search">
          <Search size={15} />
          <input placeholder="Search entries" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <ul className="list">
          {filtered.map((e) => (
            <li key={e.id}>
              <button className={`item ${e.id === selectedId ? 'active' : ''}`} onClick={() => setSelectedId(e.id)}>
                <div className="item-top">
                  <span className="item-title">{e.title || e.symbol || 'Untitled'}</span>
                  {e.outcome && <span className={`tag ${e.outcome.toLowerCase()}`}>{e.outcome}</span>}
                </div>
                <div className="item-meta">
                  {formatDate(e.date)}
                  {e.symbol && ` · ${e.symbol}`}
                  {e.side && ` · ${e.side}`}
                  {e.images.length > 0 && ` · ${e.images.length} 📷`}
                </div>
                {e.notes && <div className="item-preview">{e.notes.slice(0, 90)}</div>}
              </button>
            </li>
          ))}
          {loaded && filtered.length === 0 && (
            <li className="empty-list">{query ? 'No matches.' : 'No entries yet.'}</li>
          )}
        </ul>
      </aside>

      <main className="editor">
        {!selected ? (
          <div className="placeholder">
            <p>Select an entry, or start a new one.</p>
            <button className="btn primary" onClick={create}>
              <Plus size={16} /> New entry
            </button>
          </div>
        ) : (
          <div className="entry">
            <div className="entry-bar">
              <button className="btn ghost back" onClick={() => setSelectedId(null)}>
                ← Back
              </button>
              <span className="saved">Saved automatically</span>
              <button className="btn ghost danger" onClick={del}>
                <Trash2 size={16} /> Delete
              </button>
            </div>

            <input
              className="title"
              placeholder="Title"
              value={selected.title}
              onChange={(e) => update({ title: e.target.value })}
            />

            <div className="fields">
              <label>
                Date
                <input type="date" value={selected.date} onChange={(e) => update({ date: e.target.value })} />
              </label>
              <label>
                Pair / Symbol
                <input
                  placeholder="e.g. EURUSD"
                  value={selected.symbol}
                  onChange={(e) => update({ symbol: e.target.value.toUpperCase() })}
                />
              </label>
              <label>
                Side
                <select value={selected.side} onChange={(e) => update({ side: e.target.value as Entry['side'] })}>
                  <option value="">—</option>
                  <option>Buy</option>
                  <option>Sell</option>
                </select>
              </label>
              <label>
                Outcome
                <select
                  value={selected.outcome}
                  onChange={(e) => update({ outcome: e.target.value as Entry['outcome'] })}
                >
                  <option value="">—</option>
                  <option>Win</option>
                  <option>Loss</option>
                  <option>Breakeven</option>
                </select>
              </label>
            </div>

            <textarea
              className="notes"
              placeholder="Write your thoughts about this trade… Why did you enter? How did you feel? What did you learn?"
              value={selected.notes}
              onChange={(e) => update({ notes: e.target.value })}
            />

            <section className="images">
              <div className="images-head">
                <h2>Screenshots</h2>
                <button className="btn ghost" onClick={() => fileInput.current?.click()}>
                  <ImagePlus size={16} /> Add image
                </button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    addImages(Array.from(e.target.files ?? []));
                    e.target.value = '';
                  }}
                />
              </div>
              <div
                className="dropzone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  addImages(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/')));
                }}
              >
                {selected.images.length === 0 ? (
                  <p className="hint">
                    Paste a screenshot with <kbd>Ctrl</kbd>+<kbd>V</kbd>, drag one here, or click “Add image”.
                  </p>
                ) : (
                  <div className="grid">
                    {selected.images.map((src, i) => (
                      <figure key={i}>
                        <img src={src} alt={`Screenshot ${i + 1}`} onClick={() => setViewer(src)} />
                        <button
                          className="remove"
                          title="Remove image"
                          onClick={() => update({ images: selected.images.filter((_, j) => j !== i) })}
                        >
                          <X size={14} />
                        </button>
                      </figure>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>
        )}
      </main>

      {viewer && (
        <div className="viewer" onClick={() => setViewer(null)}>
          <img src={viewer} alt="Screenshot" />
        </div>
      )}
    </div>
  );
}
