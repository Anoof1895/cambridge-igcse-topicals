import React from 'react';
import { CheckCircle2, XCircle, CircleDashed } from 'lucide-react';
import type { CanonicalSubjectTheme } from '../utils/subjectTheme';
import type { McqLetter } from '../utils/mcqKey';

interface McqMarkSchemeCardProps {
  officialKey: McqLetter;
  selectedOption?: string | null;
  wrongAttempts?: number;
  showAttemptStatus?: boolean;
  showHeader?: boolean;
  showKeyboardHints?: boolean;
  subjectTheme: CanonicalSubjectTheme;
  paperLabel?: string;
  sessionLabel?: string;
  questionNumber: string;
  topic?: string;
  subtopic?: string;
  marks: number;
}

const chipClass =
  'inline-flex items-center px-2 py-0.5 rounded border text-[10.5px] font-mono bg-[var(--bg-inset)] border-[var(--border-hairline)] text-[var(--ink-secondary)] whitespace-nowrap';

const topicChipClass =
  'inline-flex flex-wrap items-center px-2 py-0.5 rounded border text-[10.5px] font-mono bg-[var(--bg-inset)] border-[var(--border-hairline)] text-[var(--ink-secondary)] max-w-full whitespace-normal break-words leading-snug';

const AnswerTile: React.FC<{ label: string; letter: string; tone: 'accent' | 'good' | 'bad'; theme: CanonicalSubjectTheme }> = ({
  label,
  letter,
  tone,
  theme,
}) => {
  const toneClass =
    tone === 'good'
      ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
      : tone === 'bad'
      ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
      : theme.badgeClass;
  return (
    <div className={`flex-1 flex items-center justify-between gap-3 px-3 py-2 rounded-lg border ${toneClass}`}>
      <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">{label}</span>
      <span className="font-mono font-bold text-xl leading-none">{letter}</span>
    </div>
  );
};

export const McqMarkSchemeCard: React.FC<McqMarkSchemeCardProps> = React.memo(
  ({
    officialKey,
    selectedOption = null,
    wrongAttempts = 0,
    showAttemptStatus = true,
    showHeader = true,
    showKeyboardHints = true,
    subjectTheme,
    paperLabel,
    sessionLabel,
    questionNumber,
    topic,
    subtopic,
    marks,
  }) => {
    const chosen = selectedOption ? selectedOption.toUpperCase() : '';
    const state: 'none' | 'correct' | 'wrong' = !chosen ? 'none' : chosen === officialKey ? 'correct' : 'wrong';
    const topicText = [topic, subtopic && subtopic !== topic ? subtopic : ''].filter(Boolean);

    return (
      <div className="flex-1 flex flex-col h-full w-full min-h-[300px] bg-[var(--bg-inset)] overflow-hidden transition-colors">
        {/* Header (no Annotate / Dark Paper / Zoom controls) */}
        {showHeader && (
          <div className="h-10 px-2 sm:px-2.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center gap-1.5 shrink-0 select-none">
            <span className="text-xs font-semibold text-[var(--ink-primary)] whitespace-nowrap">Mark Scheme</span>
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border font-mono tabular-nums whitespace-nowrap bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30">
              MCQ · {marks} {marks === 1 ? 'Mark' : 'Marks'}
            </span>
          </div>
        )}

        {/* Top-aligned body matching Question pane offset */}
        <div className="flex-1 min-h-0 overflow-y-auto flex items-start justify-center px-2 sm:px-4 pt-4 pb-6">
          <div
            className={`w-full max-w-xl rounded-xl border border-[var(--border-hairline)] border-t-2 bg-[var(--bg-surface)] p-4 sm:p-5 flex flex-col gap-4 ${subjectTheme.borderTopClass}`}
          >
            {/* Hero */}
            <div className="flex items-center gap-4">
              <div
                className={`w-[72px] h-[72px] shrink-0 rounded-2xl flex items-center justify-center text-white font-mono font-bold text-4xl ${subjectTheme.bgSolidClass}`}
                aria-label={`Official answer ${officialKey}`}
              >
                {officialKey}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Official Answer Key</div>
                <div className="font-editorial text-xl font-semibold text-[var(--ink-primary)]">Option {officialKey}</div>
                <div className="text-[11px] text-[var(--ink-caption)]">Question {questionNumber} · Cambridge mark scheme</div>
              </div>
            </div>

            {/* Attempt status */}
            {showAttemptStatus && (
              <div role="status" aria-live="polite" className="flex flex-col gap-2">
                {state === 'none' && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--ink-muted)]">
                    <CircleDashed className="w-4 h-4 shrink-0" />
                    <span>Not attempted yet. Press <kbd className="kbd-keycap">A</kbd>–<kbd className="kbd-keycap">D</kbd> to answer.</span>
                  </div>
                )}
                {state === 'correct' && (
                  <>
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Correct: your answer matches the key.</span>
                    </div>
                    <div className="flex gap-2">
                      <AnswerTile label="Your Answer" letter={chosen} tone="good" theme={subjectTheme} />
                      <AnswerTile label="Official Key" letter={officialKey} tone="accent" theme={subjectTheme} />
                    </div>
                  </>
                )}
                {state === 'wrong' && (
                  <>
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold bg-rose-50 dark:bg-rose-950/60 border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-rose-200">
                      <XCircle className="w-4 h-4 shrink-0" />
                      <span>
                        Mismatch{wrongAttempts > 1 ? ` · ${wrongAttempts} attempts` : ''}: the key is option {officialKey}.
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <AnswerTile label="Your Answer" letter={chosen} tone="bad" theme={subjectTheme} />
                      <AnswerTile label="Official Key" letter={officialKey} tone="accent" theme={subjectTheme} />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Metadata */}
            <div className="flex flex-wrap gap-1.5">
              {paperLabel && <span className={chipClass}>{paperLabel}</span>}
              {sessionLabel && <span className={chipClass}>{sessionLabel}</span>}
              <span className={chipClass}>Q{questionNumber}</span>
              {topicText.length > 0 && (
                <span className={topicChipClass} title={topicText.join(' › ')}>
                  <span className={`${subjectTheme.textClass} font-semibold`}>{topicText[0]}</span>
                  {topicText[1] && <span>&nbsp;› {topicText[1]}</span>}
                </span>
              )}
              <span className={chipClass}>{marks} {marks === 1 ? 'mark' : 'marks'}</span>
            </div>

            {/* Shortcut hints */}
            {showKeyboardHints && (
              <div className="hidden md:flex items-center justify-center gap-4 pt-3 border-t border-[var(--border-hairline)] text-[10.5px] text-[var(--ink-caption)]">
                <span className="inline-flex items-center gap-1"><kbd className="kbd-keycap">Space</kbd> Toggle MS</span>
                <span className="inline-flex items-center gap-1"><kbd className="kbd-keycap">←</kbd><kbd className="kbd-keycap">→</kbd> Prev / Next</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }
);
McqMarkSchemeCard.displayName = 'McqMarkSchemeCard';
