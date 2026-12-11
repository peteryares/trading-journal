import { useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ImagePlus, LogOut, Plus, Search, Trash2, X } from 'lucide-react';
import {
  Entry,
  EntryPatch,
  createEntry,
  deleteEntry,
  listEntries,
  removeImages,
  signedUrls,
  updateEntry,
  uploadImage,
} from './db';
import { supabase } from './supabase';
import Login from './Login';

type Status = 'idle' | 'saving' | 'saved' | 'error';

function formatDate(d: string) {
  return new Date(d + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const errMsg = (e: unknown) => (e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));

export default function App() {
  // undefined = still checking, null = signed out
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;
  if (!session) return <Login />;
  // key: a different account gets a fresh journal
  return <Journal key={session.user.id} userId={session.user.id} email={session.user.email ?? ''} />;
}

function Journal({ userId, email }: { userId: string; email: string }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [viewer, setViewer] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [uploading, setUploading] = useState(0);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  // Latest entries, readable from async code without stale closures
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  // Typing is saved ~0.6s after the last keystroke, not on every key
  const pending = useRef<Record<string, EntryPatch>>({});
  const timers = useRef<Record<string, number>>({});

  useEffect(() => {
    listEntries()
      .then(setEntries)
      .catch((e) => setLoadError(errMsg(e)))
      .finally(() => setLoaded(true));
  }, []);

  // Warn before closing the tab if something hasn't been saved yet
  useEffect(() => {
    const onUnload = (ev: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length || uploading) ev.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [uploading]);

  const sorted = useMemo(
    () =>
      [...entries].sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at)),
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

  // Get viewable links for the open entry's screenshots
  const imageKey = selected?.images.join('|') ?? '';
  useEffect(() => {
    const missing = selected?.images.filter((p) => !urls[p]) ?? [];
    if (!missing.length) return;
    signedUrls(missing)
      .then((m) => setUrls((u) => ({ ...u, ...m })))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, imageKey]);

  function patchEntry(id: string, patch: EntryPatch) {
    const list = entriesRef.current.map((e) => (e.id === id ? { ...e, ...patch } : e));
    entriesRef.current = list;
    setEntries(list);

    pending.current[id] = { ...pending.current[id], ...patch };
    clearTimeout(timers.current[id]);
    setStatus('saving');
    timers.current[id] = window.setTimeout(async () => {
      const p = pending.current[id];
      delete pending.current[id];
      try {
        await updateEntry(id, p);
        setStatus(Object.keys(pending.current).length ? 'saving' : 'saved');
      } catch {
        pending.current[id] = { ...p, ...pending.current[id] }; // keep it, retry on next edit
        setStatus('error');
      }
    }, 600);
  }

  const update = (patch: EntryPatch) => selected && patchEntry(selected.id, patch);

  async function create() {
    try {
      const e = await createEntry();
      setEntries((list) => [e, ...list]);
      setSelectedId(e.id);
      setStatus('idle');
    } catch (e) {
      alert("Couldn't create the entry: " + errMsg(e));
    }
  }

  async function del() {
    if (!selected || !confirm('Delete this entry?')) return;
    const entry = selected;
    clearTimeout(timers.current[entry.id]);
    delete pending.current[entry.id];
    try {
      await deleteEntry(entry);
      setEntries((list) => list.filter((e) => e.id !== entry.id));
      setSelectedId(null);
    } catch (e) {
      alert("Couldn't delete the entry: " + errMsg(e));
    }
  }

  async function addImages(files: Blob[]) {
    if (!selected || files.length === 0) return;
    const id = selected.id;
    setUploading((n) => n + files.length);
    for (const file of files) {
      try {
        const { path, blob } = await uploadImage(userId, file);
        setUrls((u) => ({ ...u, [path]: URL.createObjectURL(blob) }));
        const current = entriesRef.current.find((e) => e.id === id);
        if (current) patchEntry(id, { images: [...current.images, path] });
      } catch (e) {
        alert("Couldn't upload the image: " + errMsg(e));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function removeImage(path: string) {
    if (!selected) return;
    patchEntry(selected.id, { images: selected.images.filter((p) => p !== path) });
    removeImages([path]).catch(() => {});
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

  const statusText = { idle: 'Saved', saving: 'Saving…', saved: 'Saved', error: 'Not saved — check your connection' }[status];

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
        <div className="account">
          <span title={email}>{email}</span>
          <button className="btn ghost" onClick={() => supabase.auth.signOut()}>
            <LogOut size={15} /> Log out
          </button>
        </div>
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
          {!loaded && <li className="empty-list">Loading…</li>}
          {loadError && (
            <li className="empty-list error">
              Couldn't load your journal: {loadError}. Has <code>supabase/setup.sql</code> been run?
            </li>
          )}
          {loaded && !loadError && filtered.length === 0 && (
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
              <span className={`saved ${status === 'error' ? 'error' : ''}`}>{statusText}</span>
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
                <input type="date" value={selected.date} onChange={(e) => e.target.value && update({ date: e.target.value })} />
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
                {selected.images.length === 0 && !uploading ? (
                  <p className="hint">
                    Paste a screenshot with <kbd>Ctrl</kbd>+<kbd>V</kbd>, drag one here, or click “Add image”.
                  </p>
                ) : (
                  <div className="grid">
                    {selected.images.map((path, i) => (
                      <figure key={path}>
                        {urls[path] ? (
                          <img src={urls[path]} alt={`Screenshot ${i + 1}`} onClick={() => setViewer(urls[path])} />
                        ) : (
                          <div className="img-loading" />
                        )}
                        <button className="remove" title="Remove image" onClick={() => removeImage(path)}>
                          <X size={14} />
                        </button>
                      </figure>
                    ))}
                    {Array.from({ length: uploading }, (_, i) => (
                      <figure key={`up-${i}`}>
                        <div className="img-loading">Uploading…</div>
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
