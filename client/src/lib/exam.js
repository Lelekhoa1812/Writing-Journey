export const wordCount = (text = '') => String(text).trim().split(/\s+/).filter(Boolean).length;

export function sentenceCount(text = '') {
  const flat = String(text).replace(/\b(?:Mr|Mrs|Ms|Dr|Prof|vs|etc)\./gi, '$1').replace(/(\d)\.(\d)/g, '$1$2').trim();
  if (!flat) return 0;
  return Math.max(1, flat.split(/[.!?]+["')\]]*(?:\s+|$)/).filter((part) => part.trim()).length);
}

export const clock = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function taskOf(catalog, mode, track, part) {
  const exam = catalog?.[mode];
  const trackConfig = exam?.tracks?.[track] || exam?.tracks?.[exam?.defaultTrack];
  const tasks = trackConfig?.tasks || {};
  return tasks[part] || tasks[Object.keys(tasks)[0]];
}

export function trackOf(catalog, mode, track) {
  const exam = catalog?.[mode];
  return exam?.tracks?.[track] || exam?.tracks?.[exam?.defaultTrack];
}

export function limitText(task) {
  if (!task) return '';
  if (task.minWords && task.maxWords) return `${task.minWords} to ${task.maxWords} words`;
  if (task.minWords) return `at least ${task.minWords} words`;
  return task.recommendedWords || '';
}

export function scoreLabel(report) {
  const scale = report?.scoreScale || {};
  const precision = scale.precision ?? 0;
  return Number(report?.score ?? 0).toFixed(precision);
}

export function safeGet(key, fallback = '') {
  try { return localStorage.getItem(key) ?? fallback; } catch (error) { return fallback; }
}
export function safeSet(key, value) {
  try { localStorage.setItem(key, value); } catch (error) { /* storage can be blocked */ }
}
