// All reads and writes go to Supabase. Row Level Security (see supabase/setup.sql)
// makes sure each trader only ever gets their own entries and screenshots.
import { supabase } from './supabase';

export type Outcome = '' | 'Win' | 'Loss' | 'Breakeven';

export interface Entry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  symbol: string;
  side: '' | 'Buy' | 'Sell';
  outcome: Outcome;
  notes: string;
  images: string[]; // storage paths
  created_at: string;
}

export type EntryPatch = Partial<Omit<Entry, 'id' | 'created_at'>>;

const TABLE = 'journal_entries';
const BUCKET = 'screenshots';

export const today = () => new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD

// Load the user's entries (newest first)
export async function listEntries(): Promise<Entry[]> {
  const { data, error } = await supabase
    .from(TABLE)
    .select('*')
    .order('date', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data as Entry[];
}

// Save a new, empty entry and return it
export async function createEntry(): Promise<Entry> {
  const { data, error } = await supabase.from(TABLE).insert({ date: today() }).select().single();
  if (error) throw error;
  return data as Entry;
}

export async function updateEntry(id: string, patch: EntryPatch) {
  const { error } = await supabase
    .from(TABLE)
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

// Delete an entry and its screenshots
export async function deleteEntry(entry: Entry) {
  if (entry.images.length) await removeImages(entry.images);
  const { error } = await supabase.from(TABLE).delete().eq('id', entry.id);
  if (error) throw error;
}

// Shrink big screenshots and convert to WebP so the free 1 GB lasts much longer.
async function compress(file: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.85));
    return out && out.size < file.size ? out : file;
  } catch {
    return file; // unsupported format: upload as-is
  }
}

// Upload a screenshot; returns its storage path
export async function uploadImage(userId: string, file: Blob): Promise<{ path: string; blob: Blob }> {
  const blob = await compress(file);
  const ext = blob.type.split('/')[1] || 'png';
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type });
  if (error) throw error;
  return { path, blob };
}

export async function removeImages(paths: string[]) {
  const { error } = await supabase.storage.from(BUCKET).remove(paths);
  if (error) throw error;
}

// The bucket is private, so images are shown through temporary signed links
export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 60 * 60 * 24);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}
