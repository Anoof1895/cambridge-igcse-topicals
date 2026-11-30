import { QuestionItem } from '../types';
import { getQuestionSubject } from './questionClassification';

export type McqLetter = 'A' | 'B' | 'C' | 'D';

/** Returns a validated A–D key, or null when absent/invalid. */
export function getMcqAnswerKey(q: QuestionItem | null | undefined): McqLetter | null {
  if (!q) return null;
  const raw = q.answer || q.correct_answer || q.correctAnswer || q.key;
  const k = raw ? String(raw).trim().toUpperCase() : '';
  return /^[A-D]$/.test(k) ? (k as McqLetter) : null;
}

/** True for non-Maths questions that have a valid A–D key (mirrors SplitViewer.isMcq). */
export function hasRenderableMcqKey(q: QuestionItem | null | undefined): boolean {
  if (!q || getQuestionSubject(q) === 'mathematics') return false;
  return getMcqAnswerKey(q) !== null;
}

const SESSION_LABEL: Record<string, string> = {
  s: 'May/June',
  w: 'Oct/Nov',
  m: 'Feb/March',
};

export function formatSessionLabel(series?: string | null, year?: number | string | null): string {
  const raw = String(series ?? '').trim();
  const yr = year ? String(year) : '';
  if (!raw) return yr;
  const mapped = SESSION_LABEL[raw[0].toLowerCase()];
  if (raw.length === 1 && mapped) return `${mapped} ${yr}`.trim();
  // Already a descriptive label, e.g. "May/June 2024"
  return yr && !raw.includes(yr) ? `${raw} ${yr}` : raw;
}
