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

const CANONICAL_UNITS: Array<{
  code: string;
  unit: string;
  title: string;
  subject: Subject;
  keywords: string;
}> = [
  { code: '0580/P1', unit: 'Paper 1', title: '0580 Paper 1 — Core Non-Calculator (1h, 56 marks)', subject: 'mathematics', keywords: '0580 paper 1 p1 core non-calculator maths mathematics' },
  { code: '0580/P2', unit: 'Paper 2', title: '0580 Paper 2 — Extended Non-Calculator (1h 30m / 2h, 75–100 marks)', subject: 'mathematics', keywords: '0580 paper 2 p2 extended non-calculator maths mathematics' },
  { code: '0580/P3', unit: 'Paper 3', title: '0580 Paper 3 — Core Calculator (1h 30m / 2h, 84–104 marks)', subject: 'mathematics', keywords: '0580 paper 3 p3 core calculator maths mathematics' },
  { code: '0580/P4', unit: 'Paper 4', title: '0580 Paper 4 — Extended Calculator (2h / 2h 30m, 100–130 marks)', subject: 'mathematics', keywords: '0580 paper 4 p4 extended calculator maths mathematics' },
  { code: '0625/P1', unit: 'Paper 1', title: '0625 Paper 1 — Core Multiple Choice (45m, 40 marks)', subject: 'physics', keywords: '0625 paper 1 p1 core mcq multiple choice physics' },
  { code: '0625/P2', unit: 'Paper 2', title: '0625 Paper 2 — Extended Multiple Choice (45m, 40 marks)', subject: 'physics', keywords: '0625 paper 2 p2 extended mcq multiple choice physics' },
  { code: '0625/P3', unit: 'Paper 3', title: '0625 Paper 3 — Core Theory (1h 15m, 80 marks)', subject: 'physics', keywords: '0625 paper 3 p3 core theory physics' },
  { code: '0625/P4', unit: 'Paper 4', title: '0625 Paper 4 — Extended Theory (1h 15m, 80 marks)', subject: 'physics', keywords: '0625 paper 4 p4 extended theory physics' },
  { code: '0625/P6', unit: 'Paper 6', title: '0625 Paper 6 — Alternative to Practical (1h, 40 marks)', subject: 'physics', keywords: '0625 paper 6 p6 atp alternative practical skills physics' },
  { code: '0620/P1', unit: 'Paper 1', title: '0620 Paper 1 — Core Multiple Choice (45m, 40 marks)', subject: 'chemistry', keywords: '0620 paper 1 p1 core mcq multiple choice chemistry' },
  { code: '0620/P2', unit: 'Paper 2', title: '0620 Paper 2 — Extended Multiple Choice (45m, 40 marks)', subject: 'chemistry', keywords: '0620 paper 2 p2 extended mcq multiple choice chemistry' },
  { code: '0620/P3', unit: 'Paper 3', title: '0620 Paper 3 — Core Theory (1h 15m, 80 marks)', subject: 'chemistry', keywords: '0620 paper 3 p3 core theory chemistry' },
  { code: '0620/P4', unit: 'Paper 4', title: '0620 Paper 4 — Extended Theory (1h 15m, 80 marks)', subject: 'chemistry', keywords: '0620 paper 4 p4 extended theory chemistry' },
  { code: '0620/P6', unit: 'Paper 6', title: '0620 Paper 6 — Alternative to Practical (1h, 40 marks)', subject: 'chemistry', keywords: '0620 paper 6 p6 atp alternative practical skills chemistry' },
  { code: '0610/P1', unit: 'Paper 1', title: '0610 Paper 1 — Core Multiple Choice (45m, 40 marks)', subject: 'biology', keywords: '0610 paper 1 p1 core mcq multiple choice biology' },
  { code: '0610/P2', unit: 'Paper 2', title: '0610 Paper 2 — Extended Multiple Choice (45m, 40 marks)', subject: 'biology', keywords: '0610 paper 2 p2 extended mcq multiple choice biology' },
  { code: '0610/P3', unit: 'Paper 3', title: '0610 Paper 3 — Core Theory (1h 15m, 80 marks)', subject: 'biology', keywords: '0610 paper 3 p3 core theory biology' },
  { code: '0610/P4', unit: 'Paper 4', title: '0610 Paper 4 — Extended Theory (1h 15m, 80 marks)', subject: 'biology', keywords: '0610 paper 4 p4 extended theory biology' },
  { code: '0610/P6', unit: 'Paper 6', title: '0610 Paper 6 — Alternative to Practical (1h, 40 marks)', subject: 'biology', keywords: '0610 paper 6 p6 atp alternative practical skills biology' },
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
      {
        id: 'nav-topical-active',
        title: `Open ${activeSubjectLabel} Practice Questions`,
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
        title: `Open ${activeSubjectLabel} Test Maker`,
        subtitle: 'Build or generate printable PDF mock papers',
        category: 'Navigation / Views',
        keywords: `test maker mock exam custom paper print pdf worksheet ${activeSubject}`,
        icon: <FileText className="w-4 h-4" />,
        badge: currentView === testMakerView ? 'Active' : undefined,
        subjectAccent: activeSubject,
        action: () => executeAndClose(() => onNavigate(testMakerView)),
      },
      {
        id: 'nav-formulae',
        title: 'Toggle Formulae & Tables',
        subtitle: '0580 formulae, Periodic Table, constants & practical notes',
        category: 'Navigation / Views',
        keywords: 'data booklet formula sheet tables periodic table constants notes',
        icon: <BookOpen className="w-4 h-4" />,
        shortcut: 'D',
        subjectAccent: activeSubject,
        action: () => executeAndClose(onToggleDataBooklet),
      },
      {
        id: 'nav-home',
        title: 'Go to Home',
        subtitle: 'All 5 Cambridge IGCSE subjects and progress overview',
        category: 'Navigation / Views',
        keywords: 'home portal dashboard overview landing switch subjects',
        icon: <Home className="w-4 h-4" />,
        badge: currentView === 'home' ? 'Active' : undefined,
        action: () => executeAndClose(() => onNavigate('home')),
      },

      // Subject Switching
      {
        id: 'switch-maths',
        title: 'Switch to Mathematics (0580)',
        subtitle: 'Papers 1–4 · Core & Extended (2025+ Non-Calc)',
        category: 'Subject Switching',
        keywords: 'mathematics maths 0580 pure number algebra geometry trig non-calc calc',
        icon: <Sigma className="w-4 h-4 text-[#7E22CE] dark:text-[#C084FC]" />,
        badge: currentView !== 'home' && activeSubject === 'mathematics' ? 'Current' : '0580',
        subjectAccent: 'mathematics',
        action: () =>
          executeAndClose(() =>
            onNavigate(currentView.endsWith('test-maker') ? 'mathematics-test-maker' : 'mathematics-topical')
          ),
      },
      {
        id: 'switch-physics',
        title: 'Switch to Physics (0625)',
        subtitle: 'Papers 1–4, 6 · Core & Extended',
        category: 'Subject Switching',
        keywords: 'physics 0625 mechanics thermal waves electricity space atp',
        icon: <Atom className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" />,
        badge: currentView !== 'home' && activeSubject === 'physics' ? 'Current' : '0625',
        subjectAccent: 'physics',
        action: () =>
          executeAndClose(() =>
            onNavigate(currentView.endsWith('test-maker') ? 'physics-test-maker' : 'physics-topical')
          ),
      },
      {
        id: 'switch-chemistry',
        title: 'Switch to Chemistry (0620)',
        subtitle: 'Papers 1–4, 6 · Core & Extended',
        category: 'Subject Switching',
        keywords: 'chemistry 0620 states atoms stoichiometry reactions acids organic atp',
        icon: <FlaskConical className="w-4 h-4 text-[#C2410C] dark:text-[#FB923C]" />,
        badge: currentView !== 'home' && activeSubject === 'chemistry' ? 'Current' : '0620',
        subjectAccent: 'chemistry',
        action: () =>
          executeAndClose(() =>
            onNavigate(currentView.endsWith('test-maker') ? 'chemistry-test-maker' : 'chemistry-topical')
          ),
      },
      {
        id: 'switch-biology',
        title: 'Switch to Biology (0610)',
        subtitle: 'Papers 1–4, 6 · Core & Extended',
        category: 'Subject Switching',
        keywords: 'biology 0610 cells organisms nutrition transport genetics ecology atp',
        icon: <Dna className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />,
        badge: currentView !== 'home' && activeSubject === 'biology' ? 'Current' : '0610',
        subjectAccent: 'biology',
        action: () =>
          executeAndClose(() =>
            onNavigate(currentView.endsWith('test-maker') ? 'biology-test-maker' : 'biology-topical')
          ),
      },
      {
        id: 'switch-cs',
        title: 'Switch to Computer Science (0478)',
        subtitle: 'Paper 1 Systems & Paper 2 Algorithms (2023–2028)',
        category: 'Subject Switching',
        keywords: 'computer science cs 0478 binary hardware networks pseudocode sql logic gates',
        icon: <Cpu className="w-4 h-4 text-[#0F766E] dark:text-[#2DD4BF]" />,
        badge: currentView !== 'home' && activeSubject === 'computer-science' ? 'Current' : '0478',
        subjectAccent: 'computer-science',
        action: () =>
          executeAndClose(() =>
            onNavigate(currentView.endsWith('test-maker') ? 'computer-science-test-maker' : 'computer-science-topical')
          ),
      },

      // Quick Actions
      {
        id: 'action-toggle-theme',
        title: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`,
        subtitle: `Currently using ${theme === 'dark' ? 'Dark' : 'Light'} appearance`,
        category: 'Quick Actions',
        keywords: 'theme dark mode light mode day night color toggle',
        icon: theme === 'dark' ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-slate-600" />,
        action: () => executeAndClose(toggleTheme),
      },
      {
        id: 'action-reset-filters',
        title: 'Clear All Active Filters',
        subtitle: 'Reset paper, subtopic, year, and tier filters',
        category: 'Quick Actions',
        keywords: 'reset clear all filters remove selection',
        icon: <FilterX className="w-4 h-4 text-rose-600 dark:text-rose-400" />,
        action: () => executeAndClose(onResetFilters),
      },
    ];

    if (onToggleMarkScheme && currentView.endsWith('-topical')) {
      baseItems.push({
        id: 'action-toggle-ms',
        title: 'Toggle Mark Scheme / Split View',
        subtitle: 'Show or hide the mark scheme side by side',
        category: 'Quick Actions',
        keywords: 'mark scheme ms answers show hide toggle reveal split',
        icon: <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
        shortcut: 'Space',
        action: () => executeAndClose(onToggleMarkScheme),
      });
    }

    if (onToggleBookmarkedOnly) {
      baseItems.push({
        id: 'action-toggle-bookmarks',
        title: 'Filter by Bookmarked Questions',
        subtitle: 'Show saved questions for revision review',
        category: 'Quick Actions',
        keywords: 'bookmarks starred flagged saved review filter',
        icon: <Bookmark className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
        action: () => executeAndClose(onToggleBookmarkedOnly),
      });
    }

    const sortedUnits = [...CANONICAL_UNITS].sort((a, b) => {
      if (a.subject === activeSubject && b.subject !== activeSubject) return -1;
      if (a.subject !== activeSubject && b.subject === activeSubject) return 1;
      return 0;
    });

    for (const u of sortedUnits) {
      baseItems.push({
        id: `unit-${u.code.toLowerCase().replace('/', '-')}`,
        title: u.title,
        subtitle: `Filter to ${u.unit} (${u.code}) in ${
          u.subject === 'mathematics'
            ? 'Maths 0580'
            : u.subject === 'physics'
            ? 'Physics 0625'
            : u.subject === 'biology'
            ? 'Biology 0610'
            : u.subject === 'computer-science'
            ? 'CS 0478'
            : 'Chemistry 0620'
        }`,
        category: 'Papers & Components',
        keywords: `${u.keywords} ${u.code} ${u.title}`,
        icon: <Layers className="w-4 h-4" />,
        badge: u.code,
        subjectAccent: u.subject,
        action: () => executeAndClose(() => onSelectUnitFilter(u.subject, u.code)),
      });
    }

    return baseItems;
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

  const filteredItems = useMemo<CommandItem[]>(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return allCommands.filter(
        (item) => item.category !== 'Papers & Components' || item.subjectAccent === activeSubject
      );
    }

    const terms = trimmed.split(/\s+/).filter(Boolean);
    const matchedBase = allCommands.filter((item) => {
      const haystack = `${item.title} ${item.subtitle || ''} ${item.keywords} ${item.badge || ''}`.toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });

    const matchedQuestions: CommandItem[] = [];
    if (trimmed.length >= 2 && onSelectQuestion) {
      const pools: Array<{ subject: Subject; list: QuestionItem[] | null | undefined }> = [
        {
          subject: activeSubject,
          list:
            activeSubject === 'mathematics'
              ? mathQuestions
              : activeSubject === 'physics'
              ? physQuestions
              : activeSubject === 'biology'
              ? bioQuestions
              : activeSubject === 'computer-science'
              ? csQuestions
              : chemQuestions,
        },
        { subject: 'mathematics', list: activeSubject !== 'mathematics' ? mathQuestions : null },
        { subject: 'physics', list: activeSubject !== 'physics' ? physQuestions : null },
        { subject: 'chemistry', list: activeSubject !== 'chemistry' ? chemQuestions : null },
        { subject: 'biology', list: activeSubject !== 'biology' ? bioQuestions : null },
        { subject: 'computer-science', list: activeSubject !== 'computer-science' ? csQuestions : null },
      ];

      for (const pool of pools) {
        if (!pool.list) continue;
        for (const q of pool.list) {
          if (matchedQuestions.length >= 8) break;
          const qNum = String(q.questionNumber || q.question_number || '1');
          const searchTarget = `${q.id} Q${qNum} ${q.topic || ''} ${q.subtopic || ''} ${q.series || ''}${q.year || ''}`.toLowerCase();
          if (terms.every((t) => searchTarget.includes(t))) {
            const marks = q.marks || q.total_marks || 1;
            matchedQuestions.push({
              id: `q-${pool.subject}-${q.id}`,
              title: `${q.id} · Q${qNum}`,
              subtitle: `${q.subtopic || q.topic || 'Question'} (${marks}m)`,
              category: 'Questions',
              keywords: searchTarget,
              icon: <FileText className="w-4 h-4" />,
              badge: `${marks}m`,
              subjectAccent: pool.subject,
              action: () => executeAndClose(() => onSelectQuestion(pool.subject, q.id)),
            });
          }
        }
      }
    }

    return [...matchedBase, ...matchedQuestions];
  }, [
    query,
    allCommands,
    activeSubject,
    mathQuestions,
    physQuestions,
    chemQuestions,
    bioQuestions,
    csQuestions,
    onSelectQuestion,
    executeAndClose,
  ]);

  const groupedSections = useMemo(() => {
    const order: CommandCategory[] = [
      'Navigation / Views',
      'Subject Switching',
      'Quick Actions',
      'Papers & Components',
      'Questions',
    ];
    const sections: Array<{ category: CommandCategory; items: Array<{ item: CommandItem; flatIndex: number }> }> = [];
    let runningIndex = 0;

    for (const cat of order) {
      const catItems = filteredItems.filter((i) => i.category === cat);
      if (catItems.length > 0) {
        sections.push({
          category: cat,
          items: catItems.map((item) => ({
            item,
            flatIndex: runningIndex++,
          })),
        });
      }
    }

    return { sections, totalCount: runningIndex };
  }, [filteredItems]);

  const flatOrderedItems = useMemo(
    () => groupedSections.sections.flatMap((s) => s.items.map((x) => x.item)),
    [groupedSections]
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const el = itemRefs.current[selectedIndex];
    if (el) {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const handleModalKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatOrderedItems.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % flatOrderedItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatOrderedItems.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + flatOrderedItems.length) % flatOrderedItems.length);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = flatOrderedItems[selectedIndex];
      if (target) {
        target.action();
      }
    }
  };

  if (!isOpen) return null;

  const subjectTheme = getCanonicalSubjectTheme(activeSubject);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      className="fixed inset-0 z-[100] bg-slate-950/50 flex items-start justify-center pt-[10vh] sm:pt-[13vh] px-3 sm:px-4 select-none"
      onClick={onClose}
      onKeyDown={handleModalKeyDown}
    >
      <div
        className="w-full max-w-xl rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] overflow-hidden flex flex-col relative"
        style={{ boxShadow: 'var(--shadow-popover)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Subject Accent Rule */}
        <div
          className="h-[2px] w-full pointer-events-none shrink-0"
          style={{ backgroundColor: 'var(--subject-accent)' }}
        />

        {/* Search Input Header */}
        <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center gap-3 bg-[var(--bg-surface)]">
          <Search className={`w-4 h-4 shrink-0 ${subjectTheme.textClass}`} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command, subject, or paper (e.g. 0580/22, Vectors)..."
            className="flex-1 bg-transparent text-sm text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            autoComplete="off"
            spellCheck={false}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Clear search query"
              className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-muted)] shrink-0">
            {groupedSections.totalCount} {groupedSections.totalCount === 1 ? 'hit' : 'hits'}
          </span>
        </div>

        {/* Results List */}
        <div className="max-h-[62vh] sm:max-h-[420px] overflow-y-auto p-2 pb-4 space-y-3 bg-[var(--bg-paper)]">
          {groupedSections.sections.length === 0 ? (
            <div className="py-12 px-4 text-center">
              <p className="text-xs font-semibold text-[var(--ink-secondary)]">
                No matching commands or papers for &ldquo;{query}&rdquo;
              </p>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1">
                Try searching for papers like <span className="font-mono">0580/22</span>,{' '}
                <span className="font-mono">0625</span>, or views like{' '}
                <span className="font-mono">Test Maker</span>.
              </p>
            </div>
          ) : (
            groupedSections.sections.map((section) => (
              <div key={section.category} className="space-y-1">
                <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-muted)] flex items-center justify-between">
                  <span>{section.category}</span>
                  <span className="font-mono tabular-nums text-[10px] opacity-80">
                    {section.items.length}
                  </span>
                </div>
                <div className="space-y-0.5">
                  {section.items.map(({ item, flatIndex }) => {
                    const isSelected = flatIndex === selectedIndex;
                    const accentStyle = item.subjectAccent
                      ? getCanonicalSubjectTheme(item.subjectAccent)
                      : subjectTheme;
                    return (
                      <button
                        key={item.id}
                        ref={(el) => {
                          itemRefs.current[flatIndex] = el;
                        }}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(flatIndex)}
                        onClick={item.action}
                        className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-left border transition-colors ${
                          isSelected
                            ? `${accentStyle.selectedCardClass} text-[var(--ink-primary)]`
                            : 'border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-surface)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={`w-7 h-7 rounded-md flex items-center justify-center border shrink-0 transition-colors ${
                              isSelected
                                ? accentStyle.badgeClass
                                : 'bg-[var(--bg-inset)] border-[var(--border-hairline)] text-[var(--ink-muted)]'
                            }`}
                          >
                            {item.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-[var(--ink-primary)] truncate flex items-center gap-2">
                              <span className="truncate">{item.title}</span>
                            </div>
                            {item.subtitle && (
                              <div className="text-[11px] text-[var(--ink-muted)] truncate">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.badge && (
                            <span className="text-[10px] font-mono tabular-nums font-semibold px-1.5 py-0.5 rounded bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-secondary)]">
                              {item.badge}
                            </span>
                          )}
                          {item.shortcut && <kbd className="kbd-keycap">{item.shortcut}</kbd>}
                          {isSelected && (
                            <CornerDownLeft className={`w-3.5 h-3.5 ml-0.5 ${subjectTheme.textClass}`} />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Hints Bar */}
        <div className="px-4 py-2 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="kbd-keycap">&uarr;</kbd>
              <kbd className="kbd-keycap">&darr;</kbd>
              <span className="ml-0.5">Navigate</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="kbd-keycap">&crarr;</kbd>
              <span className="ml-0.5">Select</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="kbd-keycap">Esc</kbd>
              <span className="ml-0.5">Close</span>
            </span>
          </div>
          <span className="hidden sm:inline font-mono tabular-nums text-[10px] text-[var(--ink-muted)]">
            Cambridge IGCSE Command Palette
          </span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
