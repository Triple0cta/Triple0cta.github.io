export const STORAGE_KEY = 'khalil-world-progress-v1';
export const discoveryIds = ['about', 'skills', 'work', 'experience', 'library', 'contact'];
const allowed = new Set([...discoveryIds, 'cv', 'secret', 'cat', 'fish']);
// Any case study counts: they are added in content/, and world:data must run without its own output.
const isAllowed = id => allowed.has(id) || /^case-[a-z0-9-]+$/.test(id);
export function sanitizeProgress(value) {
  return [...new Set(Array.isArray(value) ? value.filter(isAllowed) : [])];
}
export function readProgress(storage) {
  try { return sanitizeProgress(JSON.parse(storage.getItem(STORAGE_KEY))); } catch { return []; }
}
export function discover(progress, id) { return sanitizeProgress([...progress, id]); }
export function percentage(progress) {
  return Math.round(discoveryIds.filter(id => progress.includes(id)).length / discoveryIds.length * 100);
}
export function saveProgress(storage, progress) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(sanitizeProgress(progress))); return true; } catch { return false; }
}
