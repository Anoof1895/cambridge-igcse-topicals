import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  Compass,
  FileText,
  BookOpen,
  Home,
  FlaskConical,
  Atom,
  Sigma,
  Dna,
  Cpu,
  Sun,
  Moon,
  FilterX,
  Bookmark,
  Eye,
  CornerDownLeft,
  Layers,
  Sparkles,
  X,
} from 'lucide-react';
import { AppView, QuestionItem, Subject } from '../types';
import { useTheme } from '../context/ThemeContext';
import { getCanonicalSubjectTheme } from '../utils/subjectTheme';

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: () => void;
  currentView: AppView;
  activeSubject: Subject;
  onNavigate: (view: AppView) => void;
  onToggleDataBooklet: () => void;
  onResetFilters: () => void;
  onSelectUnitFilter: (subject: Subject, unitLabel: string) => void;
  onSelectQuestion?: (subject: Subject, questionId: string) => void;
  onToggleMarkScheme?: () => void;
  onToggleBookmarkedOnly?: () => void;
  chemQuestions: QuestionItem[] | null;
  physQuestions: QuestionItem[] | null;
  mathQuestions: QuestionItem[] | null;
  bioQuestions?: QuestionItem[] | null;
  csQuestions?: QuestionItem[] | null;
}

type CommandCategory =
  | 'Navigation / Views'
  | 'Subject Switching'
  | 'Quick Actions'
  | 'Papers & Components'
  | 'Questions';

interface CommandItem {
  id: string;
  title: string;
  subtitle?: string;
  category: CommandCategory;
  keywords: string;
  icon: React.ReactNode;
  shortcut?: string;
  badge?: string;
  subjectAccent?: Subject;
  action: () => void;
}

// Canonical Cambridge IGCSE Paper Components directory
const CANONICAL_UNITS: Array<{
  code: string;
  unit: string;
  title: string;
  subject: Subject;
  keywords: string;
}> = [
  // Mathematics (0580)
  { code: '0580/P1', unit: 'Paper 1', title: '0580 Paper 1 — Core Non-Calculator (1h, 56 marks)', subject: 'mathematics', keywords: '0580 paper 1 p1 core non-calculator maths mathematics' },
  { code: '0580/P2', unit: 'Paper 2', title: '0580 Paper 2 — Extended Non-Calculator (1h 30m / 2h, 75–100 marks)', subject: 'mathematics', keywords: '0580 paper 2 p2 extended non-calculator maths mathematics' },
  { code: '0580/P3', unit: 'Paper 3', title: '0580 Paper 3 — Core Calculator (1h 30m / 2h, 84–104 marks)', subject: 'mathematics', keywords: '0580 paper 3 p3 core calculator maths mathematics' },
  { code: '0580/P4', unit: 'Paper 4', title: '0580 Paper 4 — Extended Calculator (2h / 2h 30m, 100–130 marks)', subject: 'mathematics', keywords: '0580 paper 4 p4 extended calculator maths mathematics' },

  // Physics (0625)
  { code: '0625/P1', unit: 'Paper 1', title: '0625 Paper 1 — Core Multiple Choice (45m, 40 marks)', subject: 'physics', keywords: '0625 paper 1 p1 core mcq multiple choice physics' },
  { code: '0625/P2', unit: 'Paper 2', title: '0625 Paper 2 — Extended Multiple Choice (45m, 40 marks)', subject: 'physics', keywords: '0625 paper 2 p2 extended mcq multiple choice physics' },
  { code: '0625/P3', unit: 'Paper 3', title: '0625 Paper 3 — Core Theory (1h 15m, 80 marks)', subject: 'physics', keywords: '0625 paper 3 p3 core theory physics' },
  { code: '0625/P4', unit: 'Paper 4', title: '0625 Paper 4 — Extended Theory (1h 15m, 80 marks)', subject: 'physics', keywords: '0625 paper 4 p4 extended theory physics' },
  { code: '0625/P6', unit: 'Paper 6', title: '0625 Paper 6 — Alternative to Practical (1h, 40 marks)', subject: 'physics', keywords: '0625 paper 6 p6 atp alternative practical skills physics' },

  // Chemistry (0620)
  { code: '0620/P1', unit: 'Paper 1', title: '0620 Paper 1 — Core Multiple Choice (45m, 40 marks)', subject: 'chemistry', keywords: '0620 paper 1 p1 core mcq multiple choice chemistry' },
  { code: '0620/P2', unit: 'Paper 2', title: '0620 Paper 2 — Extended Multiple Choice (45m, 40 marks)', subject: 'chemistry', keywords: '0620 paper 2 p2 extended mcq multiple choice chemistry' },
  { code: '0620/P3', unit: 'Paper 3', title: '0620 Paper 3 — Core Theory (1h 15m, 80 marks)', subject: 'chemistry', keywords: '0620 paper 3 p3 core theory chemistry' },
  { code: '0620/P4', unit: 'Paper 4', title: '0620 Paper 4 — Extended Theory (1h 15m, 80 marks)', subject: 'chemistry', keywords: '0620 paper 4 p4 extended theory chemistry' },
  { code: '0620/P6', unit: 'Paper 6', title: '0620 Paper 6 — Alternative to Practical (1h, 40 marks)', subject: 'chemistry', keywords: '0620 paper 6 p6 atp alternative practical skills chemistry' },

  // Biology (0610)
  { code: '0610/P1', unit: 'Paper 1', title: '0610 Paper 1 — Core Multiple Choice (45m, 40 marks)', subject: 'biology', keywords: '0610 paper 1 p1 core mcq multiple choice biology' },
  { code: '0610/P2', unit: 'Paper 2', title: '0610 Paper 2 — Extended Multiple Choice (45m, 40 marks)', subject: 'biology', keywords: '0610 paper 2 p2 extended mcq multiple choice biology' },
  { code: '0610/P3', unit: 'Paper 3', title: '0610 Paper 3 — Core Theory (1h 15m, 80 marks)', subject: 'biology', keywords: '0610 paper 3 p3 core theory biology' },
  { code: '0610/P4', unit: 'Paper 4', title: '0610 Paper 4 — Extended Theory (1h 15m, 80 marks)', subject: 'biology', keywords: '0610 paper 4 p4 extended theory biology' },
  { code: '0610/P6', unit: 'Paper 6', title: '0610 Paper 6 — Alternative to Practical (1h, 40 marks)', subject: 'biology', keywords: '0610 paper 6 p6 atp alternative practical skills biology' },

  // Computer Science (0478)
  { code: '0478/P1', unit: 'Paper 1', title: '0478 Paper 1 — Computer Systems (1h 45m, 75 marks)', subject: 'computer-science', keywords: '0478 paper 1 p1 computer systems binary hardware software internet ai cs' },
  { code: '0478/P2', unit: 'Paper 2', title: '0478 Paper 2 — Algorithms, Programming & Logic (1h 45m, 75 marks)', subject: 'computer-science', keywords: '0478 paper 2 p2 algorithms programming pseudocode sql boolean logic cs' },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onOpen,
  currentView,
  activeSubject,
  onNavigate,
  onToggleDataBooklet,
  onResetFilters,
  onSelectUnitFilter,
  onSelectQuestion,
  onToggleMarkScheme,
  onToggleBookmarkedOnly,
  chemQuestions,
  physQuestions,
  mathQuestions,
  bioQuestions,
  csQuestions,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Global Ctrl+K / Cmd+K and Escape listener
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        e.stopPropagation();
        if (isOpen) {
          onClose();
        } else {
          onOpen();
        }
        return;
      }

      if (e.key === 'Escape' && isOpen) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, { capture: true });
  }, [isOpen, onOpen, onClose]);

  // Reset search & focus input when opened
  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 15);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  const executeAndClose = useCallback(
    (fn: () => void) => {
      fn();
      onClose();
    },
    [onClose]
  );

  // Build static + dynamic command items
  const allCommands = useMemo<CommandItem[]>(() => {
    const activeSubjectLabel =
      activeSubject === 'mathematics'
        ? 'Mathematics (0580)'
        : activeSubject === 'physics'
        ? 'Physics (0625)'
        : activeSubject === 'biology'
        ? 'Biology (0610)'
        : activeSubject === 'computer-science'
        ? 'Computer Science (0478)'
        : 'Chemistry (0620)';

    const topicalView: AppView =
      activeSubject === 'mathematics'
        ? 'mathematics-topical'
        : activeSubject === 'physics'
        ? 'physics-topical'
        : activeSubject === 'biology'
        ? 'biology-topical'
        : activeSubject === 'computer-science'
        ? 'computer-science-topical'
        : 'chemistry-topical';

    const testMakerView: AppView =
      activeSubject === 'mathematics'
        ? 'mathematics-test-maker'
        : activeSubject === 'physics'
        ? 'physics-test-maker'
        : activeSubject === 'biology'
        ? 'biology-test-maker'
        : activeSubject === 'computer-science'
        ? 'computer-science-test-maker'
        : 'chemistry-test-maker';

    const baseItems: CommandItem[] = [
      // 1. Navigation / Views
      {
        id: 'nav-topical-active',
        title: `Open ${activeSubjectLabel} Topical Explorer`,
        subtitle: 'Browse past paper questions by paper, topic, and year',
        category: 'Navigation / Views',
        keywords: `topicals explorer questions ${activeSubject} browse practice`,
        icon: <Compass className="w-4 h-4" />,
        badge: currentView === topicalView ? 'Active' : undefined,
        subjectAccent: activeSubject,
        action: () => executeAndClose(() => onNavigate(topicalView)),
      },
      {
        id: 'nav-test-maker-active',
        title: `Open ${activeSubjectLabel} Mock Exam Builder`,
        subtitle: 'Auto-generate or build custom printable PDF mock exams',
        category: 'Navigation / Views',
        keywords: `test maker mock exam custom paper print pdf worksheet ${activeSubject}`,
        icon: <FileText className="w-4 h-4" />,
        badge: currentView === testMakerView ? 'Active' : undefined,
        subjectAccent: activeSubject,
        action: () => executeAndClose(() => onNavigate(testMakerView)),
      },
      {
        id: 'nav-home',
        title: 'Go to Cambridge Portal Dashboard',
        subtitle: 'Overview of all 5 subjects, specifications & progress telemetry',
        category: 'Navigation / Views',
        keywords: 'home portal dashboard overview landing switch subjects',
        icon: <Home className="w-4 h-4" />,
        badge: currentView === 'home' ? 'Active' : undefined,
        action: () => executeAndClose(() => onNavigate('home')),
      },

      // 2. Subject Switching
      {
        id: 'switch-maths',
        title: 'Switch to Mathematics (0580)',
        subtitle: 'Cambridge IGCSE Core & Extended (Papers 1–4, 2025+ Non-Calc)',
        category: 'Subject Switching',
        keywords: 'mathematics maths 0580 pure number algebra geometry trig non-calc calc',
        icon: <Sigma className="w-4 h-4 text-[#7E22CE] dark:text-[#C084FC]" />,
        badge: activeSubject === 'mathematics' ? 'Current' : undefined,
        subjectAccent: 'mathematics',
        action: () => executeAndClose(() => onNavigate('mathematics-topical')),
      },
      {
        id: 'switch-physics',
        title: 'Switch to Physics (0625)',
        subtitle: 'Cambridge IGCSE Core & Extended (Papers 1–4, 6)',
        category: 'Subject Switching',
        keywords: 'physics 0625 mechanics thermal waves electricity space atp',
        icon: <Atom className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />,
        badge: activeSubject === 'physics' ? 'Current' : undefined,
        subjectAccent: 'physics',
        action: () => executeAndClose(() => onNavigate('physics-topical')),
      },
      {
        id: 'switch-chemistry',
        title: 'Switch to Chemistry (0620)',
        subtitle: 'Cambridge IGCSE Core & Extended (Papers 1–4, 6)',
        category: 'Subject Switching',
        keywords: 'chemistry 0620 states atoms stoichiometry reactions acids organic atp',
        icon: <FlaskConical className="w-4 h-4 text-[#C2410C] dark:text-[#FB923C]" />,
        badge: activeSubject === 'chemistry' ? 'Current' : undefined,
        subjectAccent: 'chemistry',
        action: () => executeAndClose(() => onNavigate('chemistry-topical')),
      },
      {
        id: 'switch-biology',
        title: 'Switch to Biology (0610)',
        subtitle: 'Cambridge IGCSE Core & Extended (Papers 1–4, 6)',
        category: 'Subject Switching',
        keywords: 'biology 0610 cells organisms nutrition transport genetics ecology atp',
        icon: <Dna className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />,
        badge: activeSubject === 'biology' ? 'Current' : undefined,
        subjectAccent: 'biology',
        action: () => executeAndClose(() => onNavigate('biology-topical')),
      },
      {
        id: 'switch-cs',
        title: 'Switch to Computer Science (0478)',
        subtitle: 'Cambridge IGCSE 2023–2028 (Paper 1 Systems & Paper 2 Algorithms)',
        category: 'Subject Switching',
        keywords: 'computer science cs 0478 binary hardware networks pseudocode sql logic gates',
        icon: <Cpu className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF]" />,
        badge: activeSubject === 'computer-science' ? 'Current' : undefined,
        subjectAccent: 'computer-science',
        action: () => executeAndClose(() => onNavigate('computer-science-topical')),
      },

      // 3. Quick Actions
      {
        id: 'action-formulae',
        title: 'Open Cambridge Formula Sheets & Tables',
        subtitle: '0580 formulas, Periodic Table, constants & analysis notes',
        category: 'Quick Actions',
        keywords: 'data booklet formula sheet tables periodic table constants notes',
        icon: <BookOpen className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />,
        shortcut: 'D',
        action: () => executeAndClose(onToggleDataBooklet),
      },
      {
        id: 'action-reset-filters',
        title: 'Reset All Active Filters',
        subtitle: 'Clear all paper, subtopic, year, and tier filters',
        category: 'Quick Actions',
        keywords: 'reset clear all filters remove selection',
        icon: <FilterX className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
        action: () => executeAndClose(onResetFilters),
      },
      {
        id: 'action-toggle-theme',
        title: `Switch to ${theme === 'dark' ? 'Light Editorial' : 'Dark'} Mode`,
        subtitle: `Currently in ${theme === 'dark' ? 'Dark' : 'Light Editorial'} theme`,
        category: 'Quick Actions',
        keywords: 'theme dark mode light mode day night color toggle',
        icon: theme === 'dark' ? <Sun className="w-4 h-4 text-[#FBBF24]" /> : <Moon className="w-4 h-4 text-[var(--ink-secondary)]" />,
        action: () => executeAndClose(toggleTheme),
      },
    ];

    if (onToggleMarkScheme) {
      baseItems.push({
        id: 'action-toggle-ms',
        title: 'Toggle Mark Scheme Visibility',
        subtitle: 'Switch between Question Only and Split View (Anti-Spoil)',
        category: 'Quick Actions',
        keywords: 'mark scheme ms answers show hide toggle reveal',
        icon: <Eye className="w-4 h-4 text-[var(--ink-secondary)]" />,
        shortcut: 'Space / M',
        action: () => executeAndClose(onToggleMarkScheme),
      });
    }

    if (onToggleBookmarkedOnly) {
      baseItems.push({
        id: 'action-toggle-bookmarks',
        title: 'Filter Bookmarked Questions Only',
        subtitle: 'Show only flagged questions saved for revision review',
        category: 'Quick Actions',
        keywords: 'bookmarks starred flagged saved review filter',
        icon: <Bookmark className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
        shortcut: 'B',
        action: () => executeAndClose(onToggleBookmarkedOnly),
      });
    }

    // 4. Papers & Components
    const unitItems: CommandItem[] = CANONICAL_UNITS.map((u) => ({
      id: `unit-${u.code.toLowerCase().replace('/', '-')}`,
      title: `${u.title}`,
      subtitle: `Filter to ${u.unit} (${u.code}) in ${u.subject === 'mathematics' ? 'Maths 0580' : u.subject === 'physics' ? 'Physics 0625' : u.subject === 'biology' ? 'Biology 0610' : u.subject === 'computer-science' ? 'CS 0478' : 'Chemistry 0620'}`,
      category: 'Papers & Components',
      keywords: `${u.keywords} ${u.code} ${u.title}`,
      icon: <Layers className="w-4 h-4" />,
      badge: u.code,
      subjectAccent: u.subject,
      action: () => executeAndClose(() => onSelectUnitFilter(u.subject, u.code)),
    }));

    return [...baseItems, ...unitItems];
  }, [
    activeSubject,
    currentView,
    theme,
    onNavigate,
    onToggleDataBooklet,
    onResetFilters,
    toggleTheme,
    onToggleMarkScheme,
    onToggleBookmarkedOnly,
    onSelectUnitFilter,
    executeAndClose,
  ]);

  // Dynamic question search across loaded questions
  const dynamicQuestionCommands = useMemo<CommandItem[]>(() => {
    if (!onSelectQuestion) return [];
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length < 2) return [];

    const activePool =
      activeSubject === 'mathematics'
        ? mathQuestions
        : activeSubject === 'physics'
        ? physQuestions
        : activeSubject === 'biology'
        ? bioQuestions
        : activeSubject === 'computer-science'
        ? csQuestions
        : chemQuestions;

    if (!activePool || activePool.length === 0) return [];

    const matches: CommandItem[] = [];
    for (const q of activePool) {
      const qNum = String(q.questionNumber || q.question_number || '').toLowerCase();
      const topic = (q.topic || '').toLowerCase();
      const subtopic = (q.subtopic || '').toLowerCase();
      const id = q.id.toLowerCase();

      if (qNum.includes(trimmed) || topic.includes(trimmed) || subtopic.includes(trimmed) || id.includes(trimmed)) {
        matches.push({
          id: `q-${q.id}`,
          title: `Question ${q.questionNumber || q.question_number || '1'} (${q.marks || q.total_marks || 1}m) — ${q.subtopic || q.topic || 'Topical Question'}`,
          subtitle: `${q.id} • ${q.series ? q.series.toUpperCase() : ''}${q.year || ''}`,
          category: 'Questions',
          keywords: `${q.id} ${qNum} ${topic} ${subtopic}`,
          icon: <Sparkles className="w-4 h-4" style={{ color: 'var(--subject-accent)' }} />,
          badge: `${q.marks || q.total_marks || 1}m`,
          subjectAccent: activeSubject,
          action: () => executeAndClose(() => onSelectQuestion(activeSubject, q.id)),
        });
        if (matches.length >= 10) break;
      }
    }

    return matches;
  }, [query, activeSubject, mathQuestions, physQuestions, chemQuestions, bioQuestions, csQuestions, onSelectQuestion, executeAndClose]);

  // Filter commands by search query
  const filteredCommands = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return allCommands;
    }

    const staticMatches = allCommands.filter((cmd) => {
      return (
        cmd.title.toLowerCase().includes(trimmed) ||
        (cmd.subtitle && cmd.subtitle.toLowerCase().includes(trimmed)) ||
        cmd.keywords.toLowerCase().includes(trimmed)
      );
    });

    return [...dynamicQuestionCommands, ...staticMatches];
  }, [query, allCommands, dynamicQuestionCommands]);

  // Reset selectedIndex when results change
  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredCommands]);

  // Keyboard navigation within results
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev < filteredCommands.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : filteredCommands.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredCommands[selectedIndex]) {
        filteredCommands[selectedIndex].action();
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-slate-950/50 flex items-start justify-center pt-16 sm:pt-24 px-3 sm:px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg overflow-hidden flex flex-col max-h-[75vh]"
        style={{ boxShadow: 'var(--shadow-popover)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header */}
        <div className="h-14 px-4 border-b border-[var(--border-hairline)] flex items-center gap-3 shrink-0">
          <Search className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Type a command, subject, paper (e.g. 0580/22, Vectors), or keyword..."
            className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder-[var(--ink-caption)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="kbd-keycap shrink-0">Esc</kbd>
        </div>

        {/* Command List Body */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredCommands.length === 0 ? (
            <div className="p-8 text-center text-[var(--ink-muted)]">
              <Search className="w-8 h-8 mx-auto mb-2 opacity-40" />
              <p className="text-xs font-semibold text-[var(--ink-primary)]">No commands found</p>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1">Try searching for a subject, paper, or keyword</p>
            </div>
          ) : (
            filteredCommands.map((cmd, idx) => {
              const isSelected = idx === selectedIndex;
              const accentStyle = cmd.subjectAccent ? getCanonicalSubjectTheme(cmd.subjectAccent) : null;
              return (
                <button
                  key={cmd.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onClick={cmd.action}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border ${
                    isSelected
                      ? accentStyle
                        ? `${accentStyle.selectedCardClass} text-[var(--ink-primary)]`
                        : 'bg-[var(--bg-inset)] border-[var(--border-strong)] text-[var(--ink-primary)]'
                      : 'hover:bg-[var(--bg-inset)] text-[var(--ink-secondary)] border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="p-2 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-primary)] shrink-0">
                      {cmd.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold truncate">{cmd.title}</span>
                        {cmd.badge && (
                          <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-secondary)]">
                            {cmd.badge}
                          </span>
                        )}
                      </div>
                      {cmd.subtitle && (
                        <p className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5">
                          {cmd.subtitle}
                        </p>
                      )}
                    </div>
                  </div>

                  {cmd.shortcut && (
                    <kbd className="kbd-keycap text-[10px] shrink-0">{cmd.shortcut}</kbd>
                  )}
                  {isSelected && (
                    <CornerDownLeft className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="h-9 px-4 border-t border-[var(--border-hairline)] bg-[var(--bg-inset)] flex items-center justify-between text-[11px] text-[var(--ink-muted)] shrink-0">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="kbd-keycap mr-1">↑</kbd>
              <kbd className="kbd-keycap mr-1">↓</kbd>
              Navigate
            </span>
            <span>
              <kbd className="kbd-keycap mr-1">↵</kbd>
              Select
            </span>
          </div>
          <span>Cambridge IGCSE Commands</span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
