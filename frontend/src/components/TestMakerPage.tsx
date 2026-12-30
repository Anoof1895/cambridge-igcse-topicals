import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  FileText,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  Plus,
  Check,
  Search,
  Calendar,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Printer,
  AlertCircle,
  X,
  Eye,
  Zap,
  ChevronDown,
  Shuffle,
  PlayCircle,
  CheckCircle2,
  AlertTriangle,
  SlidersHorizontal,
  Award,
  GripVertical,
} from 'lucide-react';
import {
  QuestionItem,
  FilterState,
  Subject,
  SubjectCode,
  subjectSlugToCode,
  getPresetsForSubject,
  MockExamPreset,
  SyllabusEra,
} from '../types';
import { FilterMultiSelect, FilterOption } from './FilterMultiSelect';
import { PaperMultiSelect } from './PaperMultiSelect';
import { SubtopicMultiSelect } from './SubtopicMultiSelect';
import { SubtopicGroup, buildStaticSubtopicHierarchy } from '../constants/taxonomy';
import { getQuestionType, getQuestionSubject } from '../utils/questionClassification';
import { sortQuestionsLatestFirst, getCambridgeMetadata, formatQuestionNumber } from './QuestionList';
import { ImageCanvas } from './ImageCanvas';
import { McqMarkSchemeCard } from './McqMarkSchemeCard';
import { getCanonicalSubjectTheme } from '../utils/subjectTheme';
import { getMcqAnswerKey, hasRenderableMcqKey, formatSessionLabel } from '../utils/mcqKey';
import { resolveQuestionImageUrl, resolveMarkSchemeImageUrl } from '../utils/imageUrl';
import { useProgress } from '../context/ProgressContext';
import {
  autoGenerateExam,
  fisherYatesShuffle,
  ExamStructure,
  SmartGenerateMode,
} from '../utils/examGenerator';
import { calculateExamDurationMinutes, formatDuration } from '../utils/examDuration';
import { MockSittingModal } from './MockSittingModal';
import { FullPaperPresetsModal } from './FullPaperPresetsModal';

export { autoGenerateExam };
export type { SmartGenerateMode, ExamStructure };

interface TestMakerPageProps {
  subject?: Subject;
  questions: QuestionItem[];
  cartQuestionIds: string[];
  onAddToCart: (id: string) => void;
  onRemoveFromCart: (id: string) => void;
  onClearCart: () => void;
  onReorderCart: (newIds: string[]) => void;
  testTitle: string;
  onSetTestTitle: (title: string) => void;
}

const PAGE_SIZE = 25;

const DEFAULT_EXAM_TITLES: Record<Subject, string> = {
  mathematics: 'Cambridge IGCSE Mathematics (0580) Topical Quiz',
  physics: 'Cambridge IGCSE Physics (0625) Topical Quiz',
  chemistry: 'Cambridge IGCSE Chemistry (0620) Topical Quiz',
  biology: 'Cambridge IGCSE Biology (0610) Topical Quiz',
  'computer-science': 'Cambridge IGCSE Computer Science (0478) Topical Quiz',
};

const TARGET_PRESETS = [
  { marks: 20, label: '20m', desc: 'Quiz' },
  { marks: 40, label: '40m', desc: 'Homework' },
  { marks: 50, label: '50m', desc: 'Test' },
];

export const TestMakerPage: React.FC<TestMakerPageProps> = ({
  subject,
  questions,
  cartQuestionIds,
  onAddToCart,
  onRemoveFromCart,
  onClearCart,
  onReorderCart,
  testTitle,
  onSetTestTitle,
}) => {
  // Detect active subject
  const activeSubject: Subject = useMemo(() => {
    return subject || getQuestionSubject(questions[0]) || 'mathematics';
  }, [subject, questions]);

  const subjectCode: SubjectCode = useMemo(() => {
    return subjectSlugToCode(activeSubject);
  }, [activeSubject]);

  const isMath = activeSubject === 'mathematics';
  const isCS = activeSubject === 'computer-science';

  // Subject reactive color classes (canonical v0.4 palette)
  const accentClasses = useMemo(() => {
    switch (activeSubject) {
      case 'mathematics':
        return {
          primary: 'purple',
          text: 'text-[#7E22CE] dark:text-[#C084FC]',
          bg: 'bg-[#7E22CE] dark:bg-[#9333EA]',
          bgLight: 'bg-[#FAF5FF] dark:bg-[rgba(168,85,247,0.16)]',
          border: 'border-[#E9D5FF] dark:border-[rgba(192,132,252,0.35)]',
          gradient: 'from-[#7E22CE] to-[#6B21A8]',
          shadow: '',
          spotlight: 'rgba(126, 34, 206, 0.08)',
          borderGlow: 'rgba(126, 34, 206, 0.35)',
        };
      case 'physics':
        return {
          primary: 'blue',
          text: 'text-[#1D4ED8] dark:text-[#60A5FA]',
          bg: 'bg-[#1D4ED8] dark:bg-[#2563EB]',
          bgLight: 'bg-[#EFF6FF] dark:bg-[rgba(59,130,246,0.16)]',
          border: 'border-[#BFDBFE] dark:border-[rgba(96,165,250,0.35)]',
          gradient: 'from-[#1D4ED8] to-[#1E40AF]',
          shadow: '',
          spotlight: 'rgba(29, 78, 216, 0.08)',
          borderGlow: 'rgba(29, 78, 216, 0.35)',
        };
      case 'biology':
        return {
          primary: 'emerald',
          text: 'text-[#15803D] dark:text-[#4ADE80]',
          bg: 'bg-[#15803D] dark:bg-[#16A34A]',
          bgLight: 'bg-[#F0FDF4] dark:bg-[rgba(34,197,94,0.16)]',
          border: 'border-[#BBF7D0] dark:border-[rgba(74,222,128,0.35)]',
          gradient: 'from-[#15803D] to-[#166534]',
          shadow: '',
          spotlight: 'rgba(21, 128, 61, 0.08)',
          borderGlow: 'rgba(21, 128, 61, 0.35)',
        };
      case 'computer-science':
        return {
          primary: 'teal',
          text: 'text-[#0F766E] dark:text-[#2DD4BF]',
          bg: 'bg-[#0F766E] dark:bg-[#0D9488]',
          bgLight: 'bg-[#F0FDFA] dark:bg-[rgba(20,184,166,0.16)]',
          border: 'border-[#99F6E4] dark:border-[rgba(45,212,191,0.35)]',
          gradient: 'from-[#0F766E] to-[#115E59]',
          shadow: '',
          spotlight: 'rgba(15, 118, 110, 0.08)',
          borderGlow: 'rgba(15, 118, 110, 0.35)',
        };
      case 'chemistry':
      default:
        return {
          primary: 'orange',
          text: 'text-[#C2410C] dark:text-[#FB923C]',
          bg: 'bg-[#C2410C] dark:bg-[#EA580C]',
          bgLight: 'bg-[#FFF7ED] dark:bg-[rgba(249,115,22,0.16)]',
          border: 'border-[#FED7AA] dark:border-[rgba(251,146,60,0.35)]',
          gradient: 'from-[#C2410C] to-[#9A3412]',
          shadow: '',
          spotlight: 'rgba(194, 65, 12, 0.08)',
          borderGlow: 'rgba(194, 65, 12, 0.35)',
        };
    }
  }, [activeSubject]);

  // Center preview state: question currently being inspected
  const [previewQuestionId, setPreviewQuestionId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<'question' | 'ms' | 'split'>('question');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isExportingQP, setIsExportingQP] = useState<boolean>(false);
  const [isExportingMS, setIsExportingMS] = useState<boolean>(false);
  const [exportStatus, setExportStatus] = useState<string>('');
  const [isExportOptionsOpen, setIsExportOptionsOpen] = useState<boolean>(false);
  const [includeFormalHeader, setIncludeFormalHeader] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('includeCover');
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });
  const [includeSourceTags, setIncludeSourceTags] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('includeCitations');
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });
  const [includeHeaderFooter, setIncludeHeaderFooter] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('includeHeaderFooter');
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('includeCover', JSON.stringify(includeFormalHeader));
      localStorage.setItem('includeCitations', JSON.stringify(includeSourceTags));
      localStorage.setItem('includeHeaderFooter', JSON.stringify(includeHeaderFooter));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, [includeFormalHeader, includeSourceTags, includeHeaderFooter]);

  // Per-Subject Cart Persistence Helper (Record<string, string[]> in localStorage under 'igcse_quiz_carts')
  const persistSubjectCartToStorage = (subj: Subject, ids: string[]) => {
    try {
      const raw = localStorage.getItem('igcse_quiz_carts');
      const parsed: Record<string, string[]> = raw ? JSON.parse(raw) : {};
      parsed[subj] = ids;
      localStorage.setItem('igcse_quiz_carts', JSON.stringify(parsed));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  };

  const updateCartOrder = (newIds: string[]) => {
    onReorderCart(newIds);
    persistSubjectCartToStorage(activeSubject, newIds);
  };

  useEffect(() => {
    persistSubjectCartToStorage(activeSubject, cartQuestionIds);
  }, [activeSubject, cartQuestionIds]);

  // Native HTML5 Drag-and-Drop Reordering State & Refs
  const draggedIndexRef = useRef<number | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  // Generator Constraint Relaxation / Target Warning Toast
  const [generatorWarning, setGeneratorWarning] = useState<string | null>(null);
  const generatorWarningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showGeneratorWarning = (message: string) => {
    setGeneratorWarning(message);
    if (generatorWarningTimerRef.current) {
      clearTimeout(generatorWarningTimerRef.current);
    }
    generatorWarningTimerRef.current = setTimeout(() => {
      setGeneratorWarning(null);
    }, 6000);
  };

  // Lightweight Undo Stack for Cart Destruction Protection
  const [cartUndoStack, setCartUndoStack] = useState<string[][]>([]);
  const [showUndoToast, setShowUndoToast] = useState<boolean>(false);
  const undoToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const pushCartUndoState = (prevIds: string[]) => {
    if (prevIds.length === 0) return;
    setCartUndoStack((stack) => [...stack.slice(-9), [...prevIds]]);
    setShowUndoToast(true);
    if (undoToastTimerRef.current) {
      clearTimeout(undoToastTimerRef.current);
    }
    undoToastTimerRef.current = setTimeout(() => {
      setShowUndoToast(false);
    }, 5000);
  };

  const handleUndoCartReplace = () => {
    if (cartUndoStack.length === 0) return;
    const previousCart = cartUndoStack[cartUndoStack.length - 1];
    setCartUndoStack((stack) => stack.slice(0, -1));
    updateCartOrder(previousCart);
    if (previousCart.length > 0) {
      setPreviewQuestionId(previousCart[0]);
    }
    setShowUndoToast(false);
    if (undoToastTimerRef.current) {
      clearTimeout(undoToastTimerRef.current);
      undoToastTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (undoToastTimerRef.current) {
        clearTimeout(undoToastTimerRef.current);
      }
      if (generatorWarningTimerRef.current) {
        clearTimeout(generatorWarningTimerRef.current);
      }
    };
  }, []);

  // In-Browser Sitting Mode & Full Paper Presets Modals
  const [isSittingModalOpen, setIsSittingModalOpen] = useState<boolean>(false);
  const [isPresetsModalOpen, setIsPresetsModalOpen] = useState<boolean>(false);

  // Responsive state
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'pool' | 'preview' | 'cart'>('pool');

  // Progressive Disclosure: Popover State & Ref
  const [isFilterPopoverOpen, setIsFilterPopoverOpen] = useState<boolean>(false);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  // Question search and filtering state
  const [filters, setFilters] = useState<FilterState>({
    selectedUnits: [],
    selectedSubtopics: [],
    selectedYears: [],
    selectedSeries: [],
    searchQuery: '',
    statusFilter: 'all',
    questionType: 'all',
    bookmarkedOnly: false,
    selectedTier: 'extended',
    hideObsolete: true,
    variant: 'all',
    syllabusEra: isMath ? 'all' : '2025-2028',
  });

  const [marksFilter, setMarksFilter] = useState<string>('all');
  const [selectedPaperNums, setSelectedPaperNums] = useState<number[]>([]);
  const [searchInput, setSearchInput] = useState<string>(filters.searchQuery);
  const [calcFilter, setCalcFilter] = useState<'all' | 'calc' | 'non-calc'>('all');

  // Mark Target & Smart Auto-Generate Mock Exam State
  const [targetMarks, setTargetMarks] = useState<number>(40); // default 40m topical quiz
  const [isCustomTargetOpen, setIsCustomTargetOpen] = useState<boolean>(false);
  const [customTargetInput, setCustomTargetInput] = useState<string>('40');
  const [generateMode, setGenerateMode] = useState<SmartGenerateMode>('balanced');
  const [examStructure, setExamStructure] = useState<ExamStructure>(isMath ? 'theory_only' : 'authentic');
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(null);
  const [isSmartGenerateOpen, setIsSmartGenerateOpen] = useState<boolean>(false);
  const [lastGeneratedInfo, setLastGeneratedInfo] = useState<string | null>(null);

  // Official Cambridge Mock Presets for this subject
  const officialPresets: MockExamPreset[] = useMemo(() => {
    return getPresetsForSubject(subjectCode);
  }, [subjectCode]);

  // Click outside to close Filter Popover
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(e.target as Node)) {
        setIsFilterPopoverOpen(false);
      }
    };
    if (isFilterPopoverOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isFilterPopoverOpen]);

  // Clean cross-subject state reset when switching subjects inside Test Maker
  useEffect(() => {
    setFilters({
      selectedUnits: [],
      selectedSubtopics: [],
      selectedYears: [],
      selectedSeries: [],
      searchQuery: '',
      statusFilter: 'all',
      questionType: 'all',
      bookmarkedOnly: false,
      selectedTier: 'extended',
      hideObsolete: true,
      variant: 'all',
      syllabusEra: isMath ? 'all' : '2025-2028',
    });
    setSearchInput('');
    setMarksFilter('all');
    setSelectedPaperNums([]);
    setCurrentPage(1);
    setLastGeneratedInfo(null);
    setSelectedPresetId(null);
    setCalcFilter('all');
    setTargetMarks(40);
    setCustomTargetInput('40');
    setIsCustomTargetOpen(false);
    setIsFilterPopoverOpen(false);
    setIsPresetsModalOpen(false);
    setExamStructure(isMath ? 'theory_only' : 'authentic');
    setPreviewQuestionId(questions[0]?.id || null);
    setCartUndoStack([]);
    setShowUndoToast(false);
    setGeneratorWarning(null);
    draggedIndexRef.current = null;
    setDraggedIndex(null);
    setDragOverIndex(null);

    const isDefaultTitle = Object.values(DEFAULT_EXAM_TITLES).includes(testTitle);
    if (isDefaultTitle || !testTitle) {
      onSetTestTitle(DEFAULT_EXAM_TITLES[activeSubject]);
    }
  }, [activeSubject]);

  const { questionStatuses, bookmarks } = useProgress();

  // Debounced search input
  useEffect(() => {
    const timer = setTimeout(() => {
      if (filters.searchQuery !== searchInput) {
        setFilters((prev) => ({ ...prev, searchQuery: searchInput }));
        setCurrentPage(1);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [searchInput, filters.searchQuery]);

  // Available filter options & live counts
  const seriesList = useMemo(
    () => [
      { value: 'm', label: 'Feb/Mar (m)' },
      { value: 's', label: 'May/Jun (s)' },
      { value: 'w', label: 'Oct/Nov (w)' },
    ],
    []
  );

  const paperCounts = useMemo(() => {
    const map = new Map<number, number>();
    questions.forEach((q) => {
      if (filters.hideObsolete && (q.is_obsolete || q.obsolete)) return;
      if (q.paper) {
        map.set(q.paper, (map.get(q.paper) || 0) + 1);
      }
    });
    return map;
  }, [questions, filters.hideObsolete]);

  const yearOptions: FilterOption[] = useMemo(() => {
    const counts = new Map<number, number>();
    questions.forEach((q) => {
      if (filters.hideObsolete && (q.is_obsolete || q.obsolete)) return;
      if (q.year) {
        counts.set(q.year, (counts.get(q.year) || 0) + 1);
      }
    });
    return Array.from(counts.keys())
      .sort((a, b) => b - a)
      .map((yr) => ({
        value: String(yr),
        label: String(yr),
        count: counts.get(yr),
      }));
  }, [questions, filters.hideObsolete]);

  const seriesOptions: FilterOption[] = useMemo(() => {
    const counts = new Map<string, number>();
    questions.forEach((q) => {
      if (filters.hideObsolete && (q.is_obsolete || q.obsolete)) return;
      const s = (q.series || '').toLowerCase();
      if (!s) return;
      for (const item of seriesList) {
        if (s.includes(item.value)) {
          counts.set(item.value, (counts.get(item.value) || 0) + 1);
        }
      }
    });
    return seriesList.map((s) => ({
      value: s.value,
      label: s.label,
      count: counts.get(s.value) || 0,
    }));
  }, [questions, filters.hideObsolete, seriesList]);

  // Canonical Subtopic Hierarchy
  const subtopicHierarchy: SubtopicGroup[] = useMemo(() => {
    return buildStaticSubtopicHierarchy([], questions, activeSubject);
  }, [questions, activeSubject]);

  // Secondary filter count inside compact "Filters" popover
  const activeExtraCount = useMemo(() => {
    let count = 0;
    if (filters.selectedYears.length > 0) count++;
    if (filters.selectedSeries.length > 0) count++;
    if (marksFilter !== 'all') count++;
    if (!isCS && filters.selectedTier !== 'extended') count++;
    if (filters.variant && filters.variant !== 'all') count++;
    if (isMath && filters.syllabusEra && filters.syllabusEra !== 'all') count++;
    if (!isCS && filters.hideObsolete === false) count++;
    return count;
  }, [
    filters.selectedYears.length,
    filters.selectedSeries.length,
    marksFilter,
    isCS,
    filters.selectedTier,
    filters.variant,
    isMath,
    filters.syllabusEra,
    filters.hideObsolete,
  ]);

  const hasActiveFilters = useMemo(() => {
    return (
      Boolean(searchInput.trim()) ||
      filters.selectedSubtopics.length > 0 ||
      selectedPaperNums.length > 0 ||
      filters.selectedYears.length > 0 ||
      filters.selectedSeries.length > 0 ||
      filters.questionType !== 'all' ||
      marksFilter !== 'all' ||
      calcFilter !== 'all' ||
      filters.selectedTier !== 'extended' ||
      activeExtraCount > 0
    );
  }, [
    searchInput,
    filters.selectedSubtopics.length,
    selectedPaperNums.length,
    filters.selectedYears.length,
    filters.selectedSeries.length,
    filters.questionType,
    marksFilter,
    calcFilter,
    filters.selectedTier,
    activeExtraCount,
  ]);

  const handleResetSecondaryFilters = () => {
    setFilters((prev) => ({
      ...prev,
      selectedYears: [],
      selectedSeries: [],
      selectedTier: 'extended',
      variant: 'all',
      syllabusEra: isMath ? 'all' : '2025-2028',
      hideObsolete: true,
    }));
    setMarksFilter('all');
    setCurrentPage(1);
  };

  const handleResetAllFilters = () => {
    setSearchInput('');
    setSelectedPaperNums([]);
    setFilters({
      selectedUnits: [],
      selectedSubtopics: [],
      selectedYears: [],
      selectedSeries: [],
      searchQuery: '',
      statusFilter: 'all',
      questionType: 'all',
      bookmarkedOnly: false,
      selectedTier: 'extended',
      hideObsolete: true,
      variant: 'all',
      syllabusEra: isMath ? 'all' : '2025-2028',
    });
    setCalcFilter('all');
    setMarksFilter('all');
    setCurrentPage(1);
  };

  // Filter the question pool
  const filteredPool = useMemo(() => {
    return questions.filter((q) => {
      // 0a. Syllabus Era (0580 Mathematics)
      if (isMath && filters.syllabusEra && filters.syllabusEra !== 'all') {
        const qYear = q.year || 2025;
        if (filters.syllabusEra === '2025-2028' && (qYear < 2025 || qYear > 2026)) return false;
        if ((filters.syllabusEra === '2019-2024' || filters.syllabusEra === '2020-2024') && (qYear < 2019 || qYear > 2024)) return false;
      }

      // 0b. Paper Variant filter ('all' | 1 | 2 | 3)
      if (filters.variant && filters.variant !== 'all') {
        const qVar = Number(q.variant || 0);
        if (qVar !== Number(filters.variant)) return false;
      }

      // Obsolete filter (Tests removed Cambridge syllabus content)
      if (filters.hideObsolete && (q.is_obsolete || q.obsolete)) return false;

      // Tier filter (bypass for untiered 0478 Computer Science)
      if (!isCS && filters.selectedTier && filters.selectedTier !== 'all') {
        if (filters.selectedTier === 'extended') {
          const isExtended =
            q.tier === 'extended' ||
            q.paper === 2 ||
            q.paper === 4 ||
            (q.paper === 6 && !isMath);
          if (!isExtended) return false;
        } else if (filters.selectedTier === 'core') {
          const isCore = q.tier === 'core' || q.paper === 1 || q.paper === 3;
          if (!isCore) return false;
        }
      }

      // Paper Number filter
      if (selectedPaperNums.length > 0) {
        if (!q.paper || !selectedPaperNums.includes(q.paper)) return false;
      }

      // Calculator filter (Maths 0580)
      if (calcFilter === 'non-calc' && q.calculator_allowed !== false) return false;
      if (calcFilter === 'calc' && q.calculator_allowed === false) return false;

      // Subtopics filter
      if (filters.selectedSubtopics.length > 0) {
        const matchesSubtopic =
          (q.subtopics && q.subtopics.some((s) => filters.selectedSubtopics.includes(s))) ||
          (q.subtopic && filters.selectedSubtopics.includes(q.subtopic));
        if (!matchesSubtopic) return false;
      }

      // Year filter
      if (filters.selectedYears.length > 0 && !filters.selectedYears.includes(String(q.year))) {
        return false;
      }

      // Series filter
      if (filters.selectedSeries.length > 0) {
        const qSeries = (q.series || '').toLowerCase();
        const matches = filters.selectedSeries.some((s) => qSeries.includes(s.toLowerCase()));
        if (!matches) return false;
      }

      // Question Type filter
      if (filters.questionType !== 'all') {
        const isMcq = q.is_mcq || getQuestionType(q) === 'mcq';
        if (filters.questionType === 'mcq' && !isMcq) return false;
        if (filters.questionType === 'theory' && isMcq) return false;
      }

      // Standardized Marks filter across all subjects (1m, 2-3m, 4-5m, 6m+)
      if (marksFilter !== 'all') {
        const marks = q.marks || 0;
        if (marksFilter === '1m' && marks !== 1) return false;
        if (marksFilter === '2-3m' && (marks < 2 || marks > 3)) return false;
        if (marksFilter === '4-5m' && (marks < 4 || marks > 5)) return false;
        if (marksFilter === '6m+' && marks < 6) return false;
      }

      // Search query (topic, question number, paper ID, year, series)
      if (filters.searchQuery.trim()) {
        const query = filters.searchQuery.toLowerCase();
        const qNum = String(q.question_number ?? q.questionNumber ?? '');
        const matchQNum = qNum.toLowerCase().includes(query) || q.id.toLowerCase().includes(query);
        const matchTopic = (q.topic || '').toLowerCase().includes(query);
        const matchSubtopic = (q.subtopic || '').toLowerCase().includes(query);
        const matchSubs = (q.subtopics || []).some((s) => s.toLowerCase().includes(query));
        const matchYear = String(q.year || '').includes(query);
        const matchSeries = (q.series || '').toLowerCase().includes(query);
        if (!matchQNum && !matchTopic && !matchSubtopic && !matchSubs && !matchYear && !matchSeries) {
          return false;
        }
      }

      return true;
    }).sort(sortQuestionsLatestFirst);
  }, [questions, filters, marksFilter, selectedPaperNums, calcFilter, isMath]);

  const totalPages = Math.max(1, Math.ceil(filteredPool.length / PAGE_SIZE));
  const pagedQuestions = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredPool.slice(start, start + PAGE_SIZE);
  }, [filteredPool, currentPage]);

  // Set active preview question default to first filtered question if none selected
  useEffect(() => {
    if (!previewQuestionId && filteredPool.length > 0) {
      setPreviewQuestionId(filteredPool[0].id);
    }
  }, [filteredPool, previewQuestionId]);

  const activePreviewQuestion = useMemo(() => {
    if (!previewQuestionId) return null;
    return questions.find((q) => q.id === previewQuestionId) || null;
  }, [questions, previewQuestionId]);

  const previewMcqKey = useMemo(
    () => (hasRenderableMcqKey(activePreviewQuestion) ? getMcqAnswerKey(activePreviewQuestion) : null),
    [activePreviewQuestion]
  );

  const previewMeta = useMemo(
    () => (activePreviewQuestion ? getCambridgeMetadata(activePreviewQuestion) : null),
    [activePreviewQuestion]
  );

  const previewQNum = useMemo(
    () => (activePreviewQuestion ? formatQuestionNumber(activePreviewQuestion) : '01'),
    [activePreviewQuestion]
  );

  const previewSubjectTheme = useMemo(
    () =>
      getCanonicalSubjectTheme(
        activePreviewQuestion ? getQuestionSubject(activePreviewQuestion) : activeSubject
      ),
    [activePreviewQuestion, activeSubject]
  );

  // Current question index in filteredPool for keyboard navigation
  const currentFilteredIndex = useMemo(() => {
    if (!previewQuestionId) return -1;
    return filteredPool.findIndex((q) => q.id === previewQuestionId);
  }, [filteredPool, previewQuestionId]);

  const goToNextQuestion = () => {
    if (filteredPool.length === 0) return;
    const nextIdx = currentFilteredIndex < filteredPool.length - 1 ? currentFilteredIndex + 1 : 0;
    const nextQ = filteredPool[nextIdx];
    if (nextQ) {
      setPreviewQuestionId(nextQ.id);
      const targetPage = Math.floor(nextIdx / PAGE_SIZE) + 1;
      if (targetPage !== currentPage) {
        setCurrentPage(targetPage);
      }
    }
  };

  const goToPrevQuestion = () => {
    if (filteredPool.length === 0) return;
    const prevIdx = currentFilteredIndex > 0 ? currentFilteredIndex - 1 : filteredPool.length - 1;
    const prevQ = filteredPool[prevIdx];
    if (prevQ) {
      setPreviewQuestionId(prevQ.id);
      const targetPage = Math.floor(prevIdx / PAGE_SIZE) + 1;
      if (targetPage !== currentPage) {
        setCurrentPage(targetPage);
      }
    }
  };

  const handleToggleCartActive = () => {
    if (!activePreviewQuestion) return;
    if (cartQuestionIds.includes(activePreviewQuestion.id)) {
      onRemoveFromCart(activePreviewQuestion.id);
    } else {
      onAddToCart(activePreviewQuestion.id);
    }
  };

  // Global Keyboard Navigation in Test Maker
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      // Ignore key events if the user is interacting with form inputs, selects, buttons, or checkboxes
      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toUpperCase();
      // Escape closes open popovers or presets modal even if a toolbar button holds focus
      if (e.key === 'Escape') {
        if (isFilterPopoverOpen || isPresetsModalOpen) {
          e.preventDefault();
          setIsFilterPopoverOpen(false);
          setIsPresetsModalOpen(false);
        }
        return;
      }

      if (
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        tagName === 'BUTTON' ||
        target?.getAttribute('role') === 'checkbox' ||
        target?.closest('button, select, input, textarea, [role="checkbox"]') ||
        target?.isContentEditable
      ) {
        return;
      }

      // If presets modal or sitting modal is open, avoid background navigation
      if (isPresetsModalOpen || isSittingModalOpen) {
        return;
      }

      // ArrowRight / ArrowDown / j / J: Next question in the filtered list
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        goToNextQuestion();
        return;
      }

      // ArrowLeft / ArrowUp / k / K: Previous question in the filtered list
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        goToPrevQuestion();
        return;
      }

      // Space: Toggle Mark Scheme preview mode between Question only and Side-by-Side
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setPreviewTab((prev) => (prev === 'split' ? 'question' : 'split'));
        return;
      }

      // Enter or KeyA: Toggle add/remove active preview question to/from quiz cart
      if (e.key === 'Enter' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        handleToggleCartActive();
        return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isPresetsModalOpen,
    isSittingModalOpen,
    filteredPool,
    currentFilteredIndex,
    currentPage,
    activePreviewQuestion,
    cartQuestionIds,
  ]);

  // Full Cart Question objects preserving cart question ID order
  const cartQuestions = useMemo(() => {
    const qMap = new Map<string, QuestionItem>();
    questions.forEach((q) => qMap.set(q.id, q));
    return cartQuestionIds
      .map((id) => qMap.get(id))
      .filter((q): q is QuestionItem => q !== undefined);
  }, [questions, cartQuestionIds]);

  const totalCartMarks = useMemo(() => {
    return cartQuestions.reduce((sum, q) => sum + (q.marks || 0), 0);
  }, [cartQuestions]);

  // Check if any question in cart is non-calculator
  const cartHasNonCalc = useMemo(() => {
    return cartQuestions.some((q) => q.calculator_allowed === false);
  }, [cartQuestions]);

  // Topic distribution breakdown in cart (Largest Remainder Method ensures exact 100% sum)
  const topicDistribution = useMemo(() => {
    const map = new Map<string, number>();
    cartQuestions.forEach((q) => {
      const topicName = q.topic || 'General';
      map.set(topicName, (map.get(topicName) || 0) + (q.marks || 1));
    });
    const entries = Array.from(map.entries()).map(([name, marks]) => ({ name, marks }));
    if (totalCartMarks <= 0 || entries.length === 0) {
      return entries.map((e) => ({ ...e, percent: 0 }));
    }

    const withExact = entries.map((entry, idx) => {
      const exact = (entry.marks / totalCartMarks) * 100;
      const floored = Math.floor(exact);
      return {
        ...entry,
        idx,
        floored,
        remainder: exact - floored,
      };
    });

    let remaining = 100 - withExact.reduce((sum, item) => sum + item.floored, 0);
    const byRemainder = [...withExact].sort((a, b) => b.remainder - a.remainder);
    const bonusByIdx = new Set<number>();
    for (let i = 0; i < remaining && i < byRemainder.length; i++) {
      bonusByIdx.add(byRemainder[i].idx);
    }

    return withExact.map((item) => ({
      name: item.name,
      marks: item.marks,
      percent: item.floored + (bonusByIdx.has(item.idx) ? 1 : 0),
    }));
  }, [cartQuestions, totalCartMarks]);

  // Estimated standard duration
  const targetTimeMinutes = useMemo(() => {
    const isMcqOnly = cartQuestions.length > 0 && cartQuestions.every((q) => q.is_mcq);
    return calculateExamDurationMinutes(totalCartMarks, subjectCode, {
      isMcqOnly,
      paper: cartQuestions[0]?.paper,
    });
  }, [totalCartMarks, subjectCode, cartQuestions]);

  // 1-Click Cambridge Preset Selection Handler (Called from FullPaperPresetsModal)
  const handleApplyPreset = (preset: MockExamPreset) => {
    setSelectedPresetId(preset.id);
    setTargetMarks(preset.targetMarks);
    setCustomTargetInput(String(preset.targetMarks));
    setIsCustomTargetOpen(false);
    onSetTestTitle(`${preset.label} Mock`);

    let calcOption: 'all' | 'calc' | 'non-calc' = 'all';
    if (preset.calculatorAllowed === false) calcOption = 'non-calc';
    else if (preset.calculatorAllowed === true && isMath) calcOption = 'calc';
    setCalcFilter(calcOption);

    const structure: ExamStructure = preset.isMcqOnly
      ? 'mcq_sprint'
      : isMath
      ? 'theory_only'
      : 'authentic';
    setExamStructure(structure);

    const paperNum = parseInt(preset.component.replace('paper', ''), 10) || undefined;
    if (paperNum) setSelectedPaperNums([paperNum]);
    else setSelectedPaperNums([]);
    setFilters((prev) => ({
      ...prev,
      selectedTier: preset.tier,
      syllabusEra: (preset.syllabusEra as SyllabusEra) || prev.syllabusEra,
    }));

    const { selected, actualMarks, relaxedConstraints } = autoGenerateExam(questions, {
      subject: activeSubject,
      targetMarks: preset.targetMarks,
      questionCount: preset.questionCount,
      mode: 'balanced',
      structure,
      selectedComponents: paperNum ? [paperNum] : undefined,
      tier: preset.tier,
      syllabusEra: (preset.syllabusEra as SyllabusEra) || filters.syllabusEra,
      selectedTopics: filters.selectedUnits,
      selectedSubtopics: filters.selectedSubtopics,
      calculatorAllowed: preset.calculatorAllowed,
      isMcqOnly: preset.isMcqOnly,
      hideObsolete: true,
      questionStatuses,
      bookmarks,
    });

    if (selected.length > 0) {
      if (cartQuestionIds.length > 0) {
        pushCartUndoState(cartQuestionIds);
      }
      const newIds = selected.map((q) => q.id);
      updateCartOrder(newIds);
      setPreviewQuestionId(newIds[0]);
      setLastGeneratedInfo(`${selected.length} Qs • ${actualMarks}m`);
      if (relaxedConstraints.length > 0 || actualMarks !== preset.targetMarks) {
        const reasonText =
          relaxedConstraints.length > 0
            ? `Adjusted filters slightly: ${relaxedConstraints.join(', ')}`
            : `Closest match: ${actualMarks}m / ${preset.targetMarks}m`;
        showGeneratorWarning(reasonText);
      }
    } else {
      showGeneratorWarning('Not enough matching questions for this preset.');
    }
  };

  // Progressive Fill Remaining Handler: Appends questions to cart up to targetMarks
  const handleFillRemaining = () => {
    const neededMarks = targetMarks - totalCartMarks;
    if (neededMarks <= 0) return;

    if (hasActiveFilters && filteredPool.length === 0) {
      showGeneratorWarning('No questions match your current filters. Please adjust your filters before generating.');
      return;
    }

    const basePool = (filteredPool.length > 0 ? filteredPool : questions)
      .filter((q) => !cartQuestionIds.includes(q.id));

    if (basePool.length === 0) {
      showGeneratorWarning('No remaining questions match your active filters.');
      return;
    }

    const { selected, actualMarks, relaxedConstraints } = autoGenerateExam(basePool, {
      subject: activeSubject,
      targetMarks: neededMarks,
      mode: generateMode,
      structure: examStructure,
      tier: filters.selectedTier,
      syllabusEra: filters.syllabusEra,
      selectedTopics: filters.selectedUnits,
      selectedSubtopics: filters.selectedSubtopics,
      selectedComponents: selectedPaperNums.length > 0 ? selectedPaperNums : undefined,
      calculatorAllowed: calcFilter === 'non-calc' ? false : calcFilter === 'calc' ? true : undefined,
      hideObsolete: filters.hideObsolete,
      questionStatuses,
      bookmarks,
    });

    if (selected.length === 0) {
      showGeneratorWarning('Not enough remaining questions match your filters.');
      return;
    }

    const newIds = [...cartQuestionIds, ...selected.map((q) => q.id)];
    updateCartOrder(newIds);
    if (!previewQuestionId && selected.length > 0) {
      setPreviewQuestionId(selected[0].id);
    }
    setLastGeneratedInfo(`+${selected.length} Qs • +${actualMarks}m added`);
    if (relaxedConstraints.length > 0 || actualMarks !== neededMarks) {
      const reasonText =
        relaxedConstraints.length > 0
          ? `Adjusted filters slightly: ${relaxedConstraints.join(', ')}`
          : `Added closest match (+${actualMarks}m / +${neededMarks}m).`;
      showGeneratorWarning(reasonText);
    }
  };

  // Fresh Auto-Generate Quiz Handler
  const handleSmartGenerate = () => {
    if (hasActiveFilters && filteredPool.length === 0) {
      showGeneratorWarning('No questions match your current filters. Please adjust your filters before generating.');
      return;
    }

    const pool = filteredPool.length > 0 ? filteredPool : questions;
    if (pool.length === 0) {
      showGeneratorWarning('No questions available in the current filter pool.');
      return;
    }

    const { selected, actualMarks, relaxedConstraints } = autoGenerateExam(pool, {
      subject: activeSubject,
      targetMarks,
      mode: generateMode,
      structure: examStructure,
      tier: filters.selectedTier,
      syllabusEra: filters.syllabusEra,
      selectedTopics: filters.selectedUnits,
      selectedSubtopics: filters.selectedSubtopics,
      selectedComponents: selectedPaperNums.length > 0 ? selectedPaperNums : undefined,
      calculatorAllowed: calcFilter === 'non-calc' ? false : calcFilter === 'calc' ? true : undefined,
      hideObsolete: filters.hideObsolete,
      questionStatuses,
      bookmarks,
    });

    if (selected.length === 0) {
      showGeneratorWarning('Not enough matching questions for those filters.');
      return;
    }

    if (cartQuestionIds.length > 0) {
      pushCartUndoState(cartQuestionIds);
    }
    const newIds = selected.map((q) => q.id);
    updateCartOrder(newIds);
    setPreviewQuestionId(newIds[0]);
    onSetTestTitle(`${DEFAULT_EXAM_TITLES[activeSubject]} (${actualMarks}m)`);
    setLastGeneratedInfo(`${selected.length} Qs • ${actualMarks}m`);
    if (relaxedConstraints.length > 0 || actualMarks !== targetMarks) {
      const reasonText =
        relaxedConstraints.length > 0
          ? `Adjusted filters slightly: ${relaxedConstraints.join(', ')}`
          : `Closest match (${actualMarks}m / ${targetMarks}m).`;
      showGeneratorWarning(reasonText);
    }
  };

  const handleClearCartWithUndo = () => {
    if (cartQuestionIds.length === 0) return;
    pushCartUndoState(cartQuestionIds);
    onClearCart();
    persistSubjectCartToStorage(activeSubject, []);
  };

  const handleShuffleCart = () => {
    if (cartQuestionIds.length <= 1) return;
    const shuffled = fisherYatesShuffle(cartQuestionIds);
    updateCartOrder(shuffled);
  };

  const handleMoveUp = (index: number) => {
    if (index <= 0) return;
    const newIds = [...cartQuestionIds];
    const temp = newIds[index - 1];
    newIds[index - 1] = newIds[index];
    newIds[index] = temp;
    updateCartOrder(newIds);
  };

  const handleMoveDown = (index: number) => {
    if (index >= cartQuestionIds.length - 1) return;
    const newIds = [...cartQuestionIds];
    const temp = newIds[index + 1];
    newIds[index + 1] = newIds[index];
    newIds[index] = temp;
    updateCartOrder(newIds);
  };

  // Native HTML5 Drag-and-Drop Reordering Handlers
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    draggedIndexRef.current = index;
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', String(index));
    } catch {
      // Ignore browser-specific setData restrictions
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>, index: number) => {
    e.preventDefault();
    if (draggedIndexRef.current !== null && draggedIndexRef.current !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, dropIndex: number) => {
    e.preventDefault();
    const fromIndex = draggedIndexRef.current;
    draggedIndexRef.current = null;
    setDraggedIndex(null);
    setDragOverIndex(null);
    if (fromIndex === null || fromIndex === dropIndex) return;

    const newIds = [...cartQuestionIds];
    const [movedId] = newIds.splice(fromIndex, 1);
    newIds.splice(dropIndex, 0, movedId);
    updateCartOrder(newIds);
  };

  const handleDragEnd = () => {
    draggedIndexRef.current = null;
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  // PDF Export Handlers
  const handleExportQP = async () => {
    if (cartQuestions.length === 0) return;
    setIsExportingQP(true);
    setExportStatus('Generating Question Paper PDF...');
    try {
      const { generateQuestionPaperPDF } = await import('../utils/pdfGenerator');
      await generateQuestionPaperPDF({
        title: testTitle || DEFAULT_EXAM_TITLES[activeSubject],
        questions: cartQuestions,
        includeFormalHeader,
        includeSourceTags,
        includeHeaderFooter,
        onProgress: (_cur, _tot, text) => setExportStatus(text),
      });
    } catch (err) {
      console.error(err);
      showGeneratorWarning('Failed to generate Question Paper PDF. Please try again.');
    } finally {
      setIsExportingQP(false);
      setExportStatus('');
    }
  };

  const handleExportMS = async () => {
    if (cartQuestions.length === 0) return;
    setIsExportingMS(true);
    setExportStatus('Generating Mark Scheme PDF...');
    try {
      const { generateMarkSchemePDF } = await import('../utils/pdfGenerator');
      await generateMarkSchemePDF({
        title: testTitle || DEFAULT_EXAM_TITLES[activeSubject],
        questions: cartQuestions,
        includeFormalHeader,
        includeSourceTags,
        includeHeaderFooter,
        onProgress: (_cur, _tot, text) => setExportStatus(text),
      });
    } catch (err) {
      console.error(err);
      showGeneratorWarning('Failed to generate Mark Scheme PDF. Please try again.');
    } finally {
      setIsExportingMS(false);
      setExportStatus('');
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--bg-paper)] text-[var(--ink-primary)] select-none relative">
      {/* ===================================================================== */}
      {/* UNIFIED SLIM TOP FILTER BAR (h-11, matching Topicals TopBar)          */}
      {/* ===================================================================== */}
      <div
        role="region"
        aria-label="Test Maker Filters"
        className="relative z-30 min-h-11 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] px-2.5 sm:px-4 py-1.5 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 shrink-0"
      >
        {/* Left: Context Title & Count */}
        <div className="hidden xl:flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-primary)] shrink-0 whitespace-nowrap">
          <span>Test Maker</span>
          <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
          <span className="font-mono tabular-nums font-medium text-[var(--ink-muted)]">
            {filteredPool.length.toLocaleString()} Qs
          </span>
        </div>

        {/* Center: Search + Primary Filters + Secondary Filters Popover */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-1 lg:flex-none justify-start lg:justify-center min-w-0 flex-wrap lg:flex-nowrap">
          {/* Search Input */}
          <div className="relative w-40 sm:w-48 lg:w-52 shrink-0">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" />
            <input
              type="text"
              aria-label="Search topic, question, or year"
              placeholder="Search topic or Q#..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full h-8 bg-[var(--bg-inset)] focus:bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg pl-8 pr-6 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none focus:border-[var(--subject-accent)] transition-colors"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Papers */}
          <div className="w-32 sm:w-36 shrink-0">
            <PaperMultiSelect
              isMath={isMath}
              isCS={isCS}
              selectedPaperNums={selectedPaperNums}
              onChange={(nums) => {
                setSelectedPaperNums(nums);
                setCurrentPage(1);
              }}
              counts={paperCounts}
              fullWidth
              align="left"
            />
          </div>

          {/* Subtopics */}
          <div className="w-36 sm:w-44 shrink-0">
            <SubtopicMultiSelect
              hierarchy={subtopicHierarchy}
              selectedSubtopics={filters.selectedSubtopics}
              onChange={(subs) => {
                setFilters((prev) => ({ ...prev, selectedSubtopics: subs }));
                setCurrentPage(1);
              }}
              questions={questions}
              fullWidth
              align="left"
            />
          </div>

          {/* Quick Type / Calc Switch (>= xl) */}
          {isMath ? (
            <div className="hidden xl:flex items-center h-8 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-lg text-xs shrink-0">
              {(['all', 'non-calc', 'calc'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => {
                    setCalcFilter(c);
                    setCurrentPage(1);
                  }}
                  className={`h-7 px-2.5 rounded-md transition-colors whitespace-nowrap ${
                    calcFilter === c
                      ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] font-medium'
                  }`}
                >
                  {c === 'all' ? 'All' : c === 'non-calc' ? 'Non-Calc' : 'Calc'}
                </button>
              ))}
            </div>
          ) : !isCS ? (
            <div className="hidden xl:flex items-center h-8 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-lg text-xs shrink-0">
              {(['all', 'mcq', 'theory'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setFilters((prev) => ({ ...prev, questionType: t }));
                    setCurrentPage(1);
                  }}
                  className={`h-7 px-2.5 rounded-md transition-colors ${
                    filters.questionType === t
                      ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] font-medium'
                  }`}
                >
                  {t === 'all' ? 'All' : t === 'mcq' ? 'MCQ' : 'Theory'}
                </button>
              ))}
            </div>
          ) : null}

          {/* Secondary Filters Popover */}
          <div className="relative shrink-0" ref={filterPopoverRef}>
            <button
              type="button"
              onClick={() => setIsFilterPopoverOpen((prev) => !prev)}
              className={`h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                activeExtraCount > 0 || isFilterPopoverOpen
                  ? 'bg-[var(--subject-bg)] text-[var(--subject-accent)] border-[var(--subject-border)] font-semibold'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-secondary)] border-[var(--border-hairline)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]'
              }`}
              title="Filter by year, series, marks, tier, variant, or syllabus era"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Filters</span>
              {activeExtraCount > 0 && (
                <span className="font-mono tabular-nums text-[10px] font-bold">
                  ({activeExtraCount})
                </span>
              )}
            </button>

            {isFilterPopoverOpen && (
              <div
                className="absolute right-0 lg:left-0 lg:right-auto top-full mt-1.5 w-80 max-w-[calc(100vw-1.5rem)] p-3.5 space-y-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-hairline)] z-50 max-h-[75vh] overflow-y-auto"
                style={{ boxShadow: 'var(--shadow-popover)' }}
              >
                <div className="flex items-center justify-between pb-2 border-b border-[var(--border-hairline)]">
                  <span className="text-xs font-semibold text-[var(--ink-primary)]">
                    More Filters
                  </span>
                  {activeExtraCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetSecondaryFilters}
                      className="text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Years & Series */}
                <div className="grid grid-cols-2 gap-2">
                  <FilterMultiSelect
                    labelSingular="Year"
                    labelPlural="Years"
                    icon={<Calendar className="w-3 h-3 text-[var(--subject-accent)] shrink-0" />}
                    options={yearOptions}
                    selectedValues={filters.selectedYears}
                    onChange={(years) => {
                      setFilters((prev) => ({ ...prev, selectedYears: years }));
                      setCurrentPage(1);
                    }}
                    badgeFontMono
                    fullWidth
                    align="left"
                  />
                  <FilterMultiSelect
                    labelSingular="Series"
                    labelPlural="Series"
                    icon={<Calendar className="w-3 h-3 text-[var(--subject-accent)] shrink-0" />}
                    options={seriesOptions}
                    selectedValues={filters.selectedSeries}
                    onChange={(series) => {
                      setFilters((prev) => ({ ...prev, selectedSeries: series }));
                      setCurrentPage(1);
                    }}
                    showSearch={false}
                    fullWidth
                    align="right"
                  />
                </div>

                {/* Quick Type / Calc on < xl */}
                {isMath ? (
                  <div className="xl:hidden">
                    <span className="text-[11px] font-medium text-[var(--ink-muted)] block mb-1.5">
                      Calculator
                    </span>
                    <div className="grid grid-cols-3 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-md text-xs">
                      {(['all', 'non-calc', 'calc'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => {
                            setCalcFilter(c);
                            setCurrentPage(1);
                          }}
                          className={`py-1 rounded text-center transition-colors ${
                            calcFilter === c
                              ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {c === 'all' ? 'All' : c === 'non-calc' ? 'Non-Calc' : 'Calc'}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : !isCS ? (
                  <div className="xl:hidden">
                    <span className="text-[11px] font-medium text-[var(--ink-muted)] block mb-1.5">
                      Question Type
                    </span>
                    <div className="grid grid-cols-3 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-md text-xs">
                      {(['all', 'mcq', 'theory'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setFilters((prev) => ({ ...prev, questionType: t }));
                            setCurrentPage(1);
                          }}
                          className={`py-1 rounded text-center transition-colors ${
                            filters.questionType === t
                              ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {t === 'all' ? 'All' : t === 'mcq' ? 'MCQ' : 'Theory'}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Marks Range */}
                <div>
                  <span className="text-[11px] font-medium text-[var(--ink-muted)] block mb-1.5">
                    Marks
                  </span>
                  <div className="grid grid-cols-5 gap-0.5 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-md text-[11px]">
                    {(['all', '1m', '2-3m', '4-5m', '6m+'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setMarksFilter(m);
                          setCurrentPage(1);
                        }}
                        className={`py-1 rounded text-center font-mono tabular-nums transition-colors ${
                          marksFilter === m
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {m === 'all' ? 'All' : m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tier (non-CS) */}
                {!isCS && (
                  <div>
                    <span className="text-[11px] font-medium text-[var(--ink-muted)] block mb-1.5">
                      Tier
                    </span>
                    <div className="grid grid-cols-3 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-md text-xs">
                      {(['all', 'core', 'extended'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setFilters((prev) => ({ ...prev, selectedTier: t }));
                            setCurrentPage(1);
                          }}
                          className={`py-1 rounded text-center transition-colors ${
                            filters.selectedTier === t
                              ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {t === 'all' ? 'All' : t === 'core' ? 'Core' : 'Extended'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Paper Variant */}
                <div>
                  <span className="text-[11px] font-medium text-[var(--ink-muted)] block mb-1.5">
                    Paper Variant
                  </span>
                  <div className="grid grid-cols-4 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-md text-xs">
                    {([
                      { value: 'all', label: 'All' },
                      { value: 1, label: 'V1' },
                      { value: 2, label: 'V2' },
                      { value: 3, label: 'V3' },
                    ] as const).map((v) => (
                      <button
                        key={String(v.value)}
                        type="button"
                        onClick={() => {
                          setFilters((prev) => ({ ...prev, variant: v.value }));
                          setCurrentPage(1);
                        }}
                        className={`py-1 rounded text-center font-mono tabular-nums transition-colors ${
                          (filters.variant || 'all') === v.value
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {v.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Syllabus Era (Maths 0580) */}
                {isMath && (
                  <div>
                    <span className="text-[11px] font-medium text-[var(--ink-muted)] block mb-1.5">
                      Syllabus Era
                    </span>
                    <div className="grid grid-cols-3 bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-md text-[11px]">
                      {(['2025-2028', '2019-2024', 'all'] as const).map((era) => (
                        <button
                          key={era}
                          type="button"
                          onClick={() => {
                            setFilters((prev) => ({ ...prev, syllabusEra: era }));
                            setCurrentPage(1);
                          }}
                          className={`py-1 px-1 rounded text-center truncate transition-colors ${
                            (filters.syllabusEra === era ||
                              (era === '2019-2024' && filters.syllabusEra === '2020-2024'))
                              ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          {era === '2025-2028' ? '2025–2028' : era === '2019-2024' ? '2019–2024' : 'All'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Removed Syllabus Content */}
                {!isCS && (
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        setFilters((prev) => ({ ...prev, hideObsolete: !prev.hideObsolete }));
                        setCurrentPage(1);
                      }}
                      className={`w-full py-1.5 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 border transition-colors ${
                        filters.hideObsolete
                          ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/30'
                          : 'bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-500/30'
                      }`}
                    >
                      {filters.hideObsolete ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Obsolete Hidden</span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Showing Obsolete</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Quiet Reset when filters are active */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetAllFilters}
              title="Reset all filters"
              className="inline-flex items-center gap-1 h-8 px-2 rounded-lg text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-inset)] transition-colors shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
        </div>

        {/* Right: Preview View Mode Toggle (Desktop >= lg, matching Topicals) */}
        <div className="hidden lg:flex items-center h-8 bg-[var(--bg-inset)] p-0.5 rounded-lg border border-[var(--border-hairline)] text-xs shrink-0">
          <button
            type="button"
            onClick={() => setPreviewTab('question')}
            className={`h-7 px-2.5 rounded-md transition-colors font-medium ${
              previewTab === 'question'
                ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Question
          </button>
          <button
            type="button"
            onClick={() => setPreviewTab('split')}
            title="Split View (Space)"
            className={`h-7 px-2.5 rounded-md transition-colors font-medium ${
              previewTab === 'split'
                ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Split
          </button>
          <button
            type="button"
            onClick={() => setPreviewTab('ms')}
            className={`h-7 px-2.5 rounded-md transition-colors font-medium ${
              previewTab === 'ms'
                ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            Mark Scheme
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MOBILE/TABLET TOP TAB BAR: [ Pool (N) | Preview (Q#) | Cart (M) ]     */}
      {/* ===================================================================== */}
      <div className="flex lg:hidden items-center justify-center p-2 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] shrink-0 z-20">
        <div className="grid grid-cols-3 gap-1 w-full max-w-md bg-[var(--bg-inset)] p-1 rounded-lg border border-[var(--border-hairline)]">
          <button
            type="button"
            onClick={() => {
              setMobileTab('pool');
              setIsCartDrawerOpen(false);
            }}
            className={`min-h-[38px] px-1.5 flex items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors truncate ${
              mobileTab === 'pool'
                ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-mono tabular-nums">Pool ({filteredPool.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileTab('preview');
              setIsCartDrawerOpen(false);
            }}
            className={`min-h-[38px] px-1.5 flex items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors truncate ${
              mobileTab === 'preview'
                ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-mono tabular-nums">
              Preview{' '}
              {activePreviewQuestion
                ? `(Q${activePreviewQuestion.question_number ?? activePreviewQuestion.questionNumber ?? '1'})`
                : ''}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileTab('cart');
              setIsCartDrawerOpen(true);
            }}
            className={`min-h-[38px] px-1.5 flex items-center justify-center gap-1 rounded-md text-xs font-semibold transition-colors truncate ${
              mobileTab === 'cart'
                ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <FileText className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-mono tabular-nums">
              Cart ({cartQuestionIds.length} &middot; {totalCartMarks}m)
            </span>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3-COLUMN WORKSPACE: Full-Height Pool | Preview | Calm Paper Cart      */}
      {/* ===================================================================== */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
      {/* LEFT COLUMN: Clean Full-Height Question Pool */}
      <aside
        className={`
          border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] flex flex-col shrink-0 overflow-hidden
          w-full lg:w-[290px] xl:w-[308px]
          ${mobileTab === 'pool' ? 'flex flex-1 lg:flex-none' : 'hidden lg:flex'}
        `}
      >
        {/* Filtered Questions List */}
        <div className="flex-1 overflow-y-auto p-2 space-y-1.5 pb-4 bg-[var(--bg-paper)]">
          {pagedQuestions.length === 0 ? (
            <div className="p-8 text-center text-[var(--ink-muted)]">
              <AlertCircle className="w-6 h-6 mx-auto mb-2 text-[var(--ink-caption)]" />
              <p className="text-xs font-medium text-[var(--ink-secondary)]">No matching questions found.</p>
              <p className="text-[11px] text-[var(--ink-caption)] mt-1">
                Try relaxing subtopic or secondary filters.
              </p>
            </div>
          ) : (
            pagedQuestions.map((q) => {
              const isSelected = previewQuestionId === q.id;
              const isInCart = cartQuestionIds.includes(q.id);
              const meta = getCambridgeMetadata(q);
              const qNum = formatQuestionNumber(q);
              const qType = getQuestionType(q);

              return (
                <div
                  key={q.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setPreviewQuestionId(q.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPreviewQuestionId(q.id);
                    }
                  }}
                  style={isSelected ? { borderLeftColor: 'var(--subject-accent)' } : undefined}
                  className={`p-2.5 rounded-lg cursor-pointer transition-colors border-y border-r border-l-[3px] ${
                    isSelected
                      ? 'bg-[var(--subject-bg)] border-y-[var(--subject-border)] border-r-[var(--subject-border)]'
                      : isInCart
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-y-emerald-200 border-r-emerald-200 dark:border-y-emerald-800/60 dark:border-r-emerald-800/60 border-l-emerald-600 dark:border-l-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                      : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] border-y-[var(--border-hairline)] border-r-[var(--border-hairline)] border-l-transparent hover:border-y-[var(--border-strong)] hover:border-r-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1">
                    <div className="flex items-center gap-1.5 text-xs min-w-0">
                      <span
                        className="font-mono tabular-nums font-bold text-xs shrink-0"
                        style={isSelected ? { color: 'var(--subject-accent)' } : undefined}
                      >
                        Q{qNum}
                      </span>
                      <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
                      <span className="font-mono tabular-nums text-[11px] font-medium text-[var(--ink-secondary)] shrink-0">
                        {q.marks ?? q.total_marks ?? 1}m
                      </span>
                      {isMath && meta.isNonCalc && (
                        <>
                          <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
                          <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400 truncate">
                            Non-Calc
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isInCart) {
                          onRemoveFromCart(q.id);
                        } else {
                          onAddToCart(q.id);
                        }
                      }}
                      title={isInCart ? 'Remove from test' : 'Add to test'}
                      className={`flex items-center justify-center gap-1 h-6 px-2 rounded-md text-[11px] font-semibold transition-colors shrink-0 ${
                        isInCart
                          ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/40'
                          : 'bg-[var(--bg-inset)] text-[var(--ink-secondary)] border border-[var(--border-hairline)] hover:bg-[var(--action-primary-bg)] hover:text-[var(--action-primary-fg)] hover:border-[var(--action-primary-bg)]'
                      }`}
                    >
                      {isInCart ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span>Added</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3" />
                          <span>Add</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p
                    className="text-[11px] text-[var(--ink-primary)] truncate font-medium"
                    title={q.subtopic || q.topic}
                  >
                    {q.subtopic || q.topic}
                  </p>
                  <p className="text-[10px] text-[var(--ink-muted)] mt-0.5 truncate tabular-nums">
                    <span className="font-mono font-medium text-[var(--ink-secondary)]">
                      {meta.paperLabel}
                    </span>
                    {meta.seriesTag && <> &middot; <span className="font-mono">{meta.seriesTag}</span></>}
                    {meta.year && meta.seriesTag !== String(meta.year) && <> ({meta.year})</>}
                    {!isMath && !isCS && <> &middot; {qType === 'mcq' ? 'MCQ' : 'Theory'}</>}
                  </p>
                </div>
              );
            })
          )}
        </div>

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="h-10 px-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0 text-xs text-[var(--ink-muted)]">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              aria-label="Previous page"
              title="Previous page"
              className="p-1 rounded hover:bg-[var(--bg-inset)] text-[var(--ink-secondary)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono tabular-nums text-[11px] text-[var(--ink-secondary)]">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              aria-label="Next page"
              title="Next page"
              className="p-1 rounded hover:bg-[var(--bg-inset)] text-[var(--ink-secondary)] disabled:opacity-30 disabled:pointer-events-none transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>

      {/* ========================================================================= */}
      {/* CENTER COLUMN: Live Question & Mark Scheme Preview Pane                  */}
      {/* ========================================================================= */}
      <main
        className={`
          flex-1 min-w-0 flex flex-col h-full bg-[var(--bg-paper)] overflow-hidden
          w-full
          ${mobileTab === 'preview' ? 'flex' : 'hidden lg:flex'}
        `}
      >
        {/* Clean Preview Header Bar */}
        <div className="h-11 px-3 sm:px-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between shrink-0 gap-2 overflow-hidden">
          {activePreviewQuestion ? (
            <div className="flex items-center gap-1.5 sm:gap-2 flex-1 min-w-0 overflow-hidden">
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={goToPrevQuestion}
                  disabled={filteredPool.length <= 1}
                  aria-label="Previous question"
                  title="Previous question (←, ↑, K)"
                  className="w-7 h-7 flex items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 disabled:pointer-events-none transition-colors shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={goToNextQuestion}
                  disabled={filteredPool.length <= 1}
                  aria-label="Next question"
                  title="Next question (→, ↓, J)"
                  className="w-7 h-7 flex items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-30 disabled:pointer-events-none transition-colors shrink-0"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <span
                className={`inline-flex font-mono tabular-nums font-bold text-xs sm:text-sm tracking-tight shrink-0 whitespace-nowrap ${previewSubjectTheme.textClass}`}
                title={
                  previewMeta?.paperLabel
                    ? `${previewMeta.paperLabel}${previewMeta.seriesTag ? ` · ${previewMeta.seriesTag}` : ''}${previewMeta.year && previewMeta.seriesTag !== String(previewMeta.year) ? ` (${previewMeta.year})` : ''} · Q${previewQNum}`
                    : `Q${previewQNum}`
                }
              >
                {previewMeta?.paperLabel
                  ? `${previewMeta.paperLabel}${previewMeta.seriesTag ? ` · ${previewMeta.seriesTag}` : ''} · Q${previewQNum}`
                  : `Q${previewQNum}`}
              </span>

              <span aria-hidden="true" className="hidden sm:inline text-[var(--border-strong)]">&middot;</span>

              <span className="hidden sm:inline font-mono tabular-nums text-xs font-medium text-[var(--ink-secondary)] shrink-0 whitespace-nowrap">
                {activePreviewQuestion.marks ?? activePreviewQuestion.total_marks ?? 1}m
              </span>

              {isMath && previewMeta && (
                <>
                  <span aria-hidden="true" className="hidden sm:inline text-[var(--border-strong)]">&middot;</span>
                  <span
                    className={`hidden sm:inline text-xs font-medium shrink-0 whitespace-nowrap ${
                      previewMeta.isNonCalc
                        ? 'text-rose-700 dark:text-rose-400'
                        : 'text-[var(--ink-muted)]'
                    }`}
                  >
                    {previewMeta.isNonCalc ? 'Non-Calc' : 'Calc'}
                  </span>
                </>
              )}

              {previewMeta?.tier && (
                <>
                  <span aria-hidden="true" className="hidden md:inline text-[var(--border-strong)]">&middot;</span>
                  <span className="hidden md:inline text-xs font-medium text-[var(--ink-muted)] shrink-0 whitespace-nowrap capitalize">
                    {previewMeta.tier}
                  </span>
                </>
              )}

              <span aria-hidden="true" className="hidden xl:inline text-[var(--border-strong)]">&middot;</span>

              <span
                className="text-xs text-[var(--ink-secondary)] font-medium min-w-0 flex-1 truncate hidden xl:block"
                title={`${activePreviewQuestion.topic} · ${activePreviewQuestion.subtopic}`}
              >
                {activePreviewQuestion.topic} &middot; {activePreviewQuestion.subtopic}
              </span>
            </div>
          ) : (
            <span className="text-xs text-[var(--ink-muted)] truncate">
              No question selected for preview
            </span>
          )}

          {/* Mobile View Toggle (< lg) + Primary Add/Remove Button */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="flex lg:hidden items-center bg-[var(--bg-inset)] p-0.5 rounded-md border border-[var(--border-hairline)] text-[11px]">
              <button
                type="button"
                onClick={() => setPreviewTab('question')}
                className={`px-2 py-0.5 rounded font-medium ${
                  previewTab === 'question'
                    ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                Q
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('split')}
                className={`px-2 py-0.5 rounded font-medium ${
                  previewTab === 'split'
                    ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                Split
              </button>
              <button
                type="button"
                onClick={() => setPreviewTab('ms')}
                className={`px-2 py-0.5 rounded font-medium ${
                  previewTab === 'ms'
                    ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                    : 'text-[var(--ink-muted)]'
                }`}
              >
                MS
              </button>
            </div>

            {activePreviewQuestion && (
              <button
                type="button"
                onClick={handleToggleCartActive}
                className={`flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-semibold transition-colors shrink-0 whitespace-nowrap ${
                  cartQuestionIds.includes(activePreviewQuestion.id)
                    ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/40 hover:bg-rose-100 dark:hover:bg-rose-500/25'
                    : 'bg-[var(--action-primary-bg)] hover:bg-[var(--action-primary-hover)] text-[var(--action-primary-fg)]'
                }`}
              >
                {cartQuestionIds.includes(activePreviewQuestion.id) ? (
                  <>
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Remove</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>Add to Test</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Preview Canvas Workspace */}
        <div
          className={`flex-1 relative bg-[var(--bg-paper)] ${
            previewTab === 'split'
              ? 'flex flex-col 2xl:grid 2xl:grid-cols-2 overflow-y-auto 2xl:overflow-hidden pb-16 lg:pb-0'
              : 'flex flex-col overflow-hidden pb-16 lg:pb-0'
          }`}
        >
          {activePreviewQuestion ? (
            <>
              {(previewTab === 'question' || previewTab === 'split') && (
                <div
                  className={`flex flex-col min-w-0 ${
                    previewTab === 'split'
                      ? 'min-h-[420px] flex-1 2xl:min-h-0 2xl:h-full overflow-hidden border-b 2xl:border-b-0 2xl:border-r border-[var(--border-hairline)]'
                      : 'flex-1 h-full overflow-hidden'
                  }`}
                >
                  <ImageCanvas
                    src={resolveQuestionImageUrl(activePreviewQuestion)}
                    title={`Question ${previewQNum}`}
                    badgeText={`${activePreviewQuestion.marks}m`}
                    badgeColor={
                      activeSubject === 'mathematics'
                        ? 'purple'
                        : activeSubject === 'physics'
                        ? 'blue'
                        : activeSubject === 'biology'
                        ? 'emerald'
                        : activeSubject === 'computer-science'
                        ? 'teal'
                        : 'orange'
                    }
                    activeSubject={activeSubject}
                    placeholderTitle="Question image unavailable"
                    placeholderMessage="Couldn't load this question image."
                    enableAnnotation={true}
                    questionId={activePreviewQuestion.id}
                    paperCitation={
                      previewMeta?.paperLabel
                        ? `${previewMeta.paperLabel}${previewMeta.seriesTag ? ` · ${previewMeta.seriesTag}` : ''} · Q${previewQNum}`
                        : undefined
                    }
                  />
                </div>
              )}

              {(previewTab === 'ms' || previewTab === 'split') && (
                <div
                  className={`flex flex-col min-w-0 ${
                    previewTab === 'split'
                      ? 'min-h-[420px] flex-1 2xl:min-h-0 2xl:h-full overflow-hidden'
                      : 'flex-1 h-full overflow-hidden'
                  }`}
                >
                  {previewMcqKey ? (
                    <McqMarkSchemeCard
                      officialKey={previewMcqKey}
                      showAttemptStatus={false}
                      subjectTheme={getCanonicalSubjectTheme(getQuestionSubject(activePreviewQuestion))}
                      paperLabel={previewMeta?.paperLabel}
                      sessionLabel={formatSessionLabel(previewMeta?.series, previewMeta?.year)}
                      questionNumber={formatQuestionNumber(activePreviewQuestion)}
                      topic={activePreviewQuestion.unit || activePreviewQuestion.topic}
                      subtopic={activePreviewQuestion.subtopic}
                      marks={activePreviewQuestion.marks ?? activePreviewQuestion.total_marks ?? 1}
                    />
                  ) : (
                    <ImageCanvas
                      src={resolveMarkSchemeImageUrl(activePreviewQuestion)}
                      title={`Mark Scheme · Q${previewQNum}`}
                      badgeColor="emerald"
                      activeSubject={activeSubject}
                      placeholderTitle="Mark scheme unavailable"
                      placeholderMessage="The mark scheme isn't available for this question."
                      enableAnnotation={true}
                      questionId={`${activePreviewQuestion.id}-ms`}
                      paperCitation={
                        previewMeta?.paperLabel
                          ? `${previewMeta.paperLabel}${previewMeta.seriesTag ? ` · ${previewMeta.seriesTag}` : ''} · Q${previewQNum}`
                          : undefined
                      }
                    />
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-[var(--ink-muted)] text-xs">
              Select any question on the left to preview.
            </div>
          )}
        </div>
      </main>

      {/* ========================================================================= */}
      {/* FLOATING PAPER CART BUTTON (1024px - 1279px)                              */}
      {/* ========================================================================= */}
      {!isCartDrawerOpen && mobileTab !== 'cart' && (
        <div className="fixed bottom-5 right-5 z-40 hidden lg:block xl:hidden">
          <button
            type="button"
            onClick={() => setIsCartDrawerOpen(true)}
            className="flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-[var(--action-primary-bg)] hover:bg-[var(--action-primary-hover)] text-[var(--action-primary-fg)] font-semibold text-xs border border-[var(--border-strong)] transition-colors select-none"
            style={{ boxShadow: 'var(--shadow-popover)' }}
            title="Open Paper Cart"
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Paper Cart ({cartQuestionIds.length})</span>
            <span className="font-mono tabular-nums text-[11px] opacity-85">
              {totalCartMarks}m
            </span>
          </button>
        </div>
      )}

      {/* Laptop Backdrop for Cart Drawer (1024px - 1279px) */}
      {isCartDrawerOpen && (
        <div
          className="hidden lg:block xl:hidden fixed inset-0 top-14 z-40 bg-slate-950/50"
          onClick={() => {
            setIsCartDrawerOpen(false);
            if (mobileTab === 'cart') setMobileTab('pool');
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* RIGHT COLUMN: Calm, Flat Paper Cart & PDF Builder                         */}
      {/* ========================================================================= */}
      <aside
        className={`
          bg-[var(--bg-surface)] flex flex-col shrink-0 overflow-hidden transition-transform duration-200
          w-full flex-1 min-h-0 h-full max-h-full lg:flex-none
          lg:fixed lg:top-14 lg:bottom-0 lg:right-0 lg:z-50 lg:w-[22rem] lg:border-l lg:border-[var(--border-hairline)]
          xl:static xl:w-[316px] 2xl:w-[340px] xl:z-auto xl:border-l xl:border-[var(--border-hairline)] xl:translate-x-0
          ${mobileTab === 'cart' ? 'flex' : 'hidden'}
          ${isCartDrawerOpen ? 'lg:translate-x-0 lg:flex' : 'lg:translate-x-full xl:translate-x-0 xl:flex'}
        `}
        style={isCartDrawerOpen && mobileTab !== 'cart' ? { boxShadow: 'var(--shadow-popover)' } : undefined}
      >
        {/* Zone 1: Flat Cart Header, Inline Target Bar & Builder Controls */}
        <div className="px-3.5 py-3 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2.5 shrink-0">
          {/* Paper Title + Subtle Actions */}
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={testTitle}
              onChange={(e) => onSetTestTitle(e.target.value)}
              placeholder="Paper title..."
              aria-label="Paper Title"
              className="flex-1 min-w-0 bg-transparent hover:bg-[var(--bg-inset)] focus:bg-[var(--bg-inset)] border border-transparent hover:border-[var(--border-hairline)] focus:border-[var(--subject-accent)] rounded-md px-2 py-1 -ml-2 text-[13px] font-semibold text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none transition-colors truncate"
            />
            {cartQuestionIds.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={handleShuffleCart}
                  aria-label="Shuffle questions order"
                  title="Shuffle order"
                  className="p-1.5 rounded-md hover:bg-[var(--bg-inset)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors shrink-0"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleClearCartWithUndo}
                  className="text-[11px] text-rose-600 hover:text-rose-700 dark:text-rose-400 font-medium px-1 transition-colors shrink-0"
                  title="Clear all questions"
                >
                  Clear
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setIsCartDrawerOpen(false);
                if (mobileTab === 'cart') setMobileTab('preview');
              }}
              aria-label="Close paper cart"
              className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-subtle)] xl:hidden shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Inline Progress Summary + Target Line */}
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
              <div className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-mono font-bold text-sm text-[var(--ink-primary)]">
                  {totalCartMarks} / {targetMarks}
                </span>
                <span className="text-[11px] text-[var(--ink-muted)]">marks</span>
                <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
                <span className="text-[11px] text-[var(--ink-muted)] font-mono">
                  {cartQuestions.length} Qs
                </span>
                <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
                <span className="text-[11px] text-[var(--ink-muted)] font-mono">
                  {formatDuration(targetTimeMinutes)}
                </span>
                {isMath && cartHasNonCalc && (
                  <>
                    <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
                    <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400">
                      Non-Calc
                    </span>
                  </>
                )}
              </div>

              {totalCartMarks === targetMarks ? (
                <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                  Target met
                </span>
              ) : totalCartMarks > targetMarks ? (
                <span className="text-[11px] font-mono font-medium text-amber-700 dark:text-amber-400 shrink-0">
                  +{totalCartMarks - targetMarks}m over
                </span>
              ) : null}
            </div>

            {/* Slim Progress Bar */}
            <div
              className="w-full h-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden"
              role="progressbar"
              aria-label="Target marks progress"
              aria-valuenow={totalCartMarks}
              aria-valuemin={0}
              aria-valuemax={targetMarks}
            >
              <div
                className={`h-full transition-all duration-300 rounded-full ${
                  totalCartMarks === targetMarks
                    ? 'bg-emerald-600 dark:bg-emerald-500'
                    : totalCartMarks > targetMarks
                    ? 'bg-amber-600 dark:bg-amber-500'
                    : ''
                }`}
                style={{
                  width: `${Math.min(100, Math.round((totalCartMarks / Math.max(1, targetMarks)) * 100))}%`,
                  ...(totalCartMarks !== targetMarks && totalCartMarks <= targetMarks
                    ? { backgroundColor: 'var(--subject-accent)' }
                    : {}),
                }}
              />
            </div>

            {/* Single-Line Target Marks Selector */}
            <div className="flex items-center justify-between gap-1.5 pt-0.5">
              <span className="text-[11px] text-[var(--ink-muted)] shrink-0">Target</span>
              <div className="flex items-center gap-1">
                {TARGET_PRESETS.map((pill) => {
                  const isSelected = targetMarks === pill.marks && !isCustomTargetOpen;
                  return (
                    <button
                      key={pill.marks}
                      type="button"
                      onClick={() => {
                        setTargetMarks(pill.marks);
                        setIsCustomTargetOpen(false);
                      }}
                      title={`${pill.label} (${pill.desc})`}
                      className={`h-6 px-2 rounded text-[11px] font-mono tabular-nums transition-colors ${
                        isSelected
                          ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)] font-medium'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}

                {isCustomTargetOpen ? (
                  <input
                    type="number"
                    min={5}
                    max={200}
                    aria-label="Custom target marks"
                    value={customTargetInput}
                    onChange={(e) => {
                      setCustomTargetInput(e.target.value);
                      const val = parseInt(e.target.value, 10);
                      if (!isNaN(val) && val > 0) setTargetMarks(val);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Escape') {
                        setIsCustomTargetOpen(false);
                      }
                    }}
                    onBlur={() => {
                      if (!targetMarks || targetMarks <= 0) {
                        setTargetMarks(40);
                        setCustomTargetInput('40');
                      }
                      setIsCustomTargetOpen(false);
                    }}
                    autoFocus
                    className="w-14 h-6 px-1.5 text-center text-[11px] font-mono tabular-nums font-semibold bg-[var(--bg-inset)] border border-[var(--subject-accent)] rounded text-[var(--ink-primary)] focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomTargetOpen(true);
                      setCustomTargetInput(String(targetMarks));
                    }}
                    className={`h-6 px-2 rounded text-[11px] font-mono tabular-nums transition-colors ${
                      targetMarks !== 20 && targetMarks !== 40 && targetMarks !== 50
                        ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)] font-medium'
                    }`}
                  >
                    {targetMarks !== 20 && targetMarks !== 40 && targetMarks !== 50
                      ? `${targetMarks}m`
                      : 'Custom'}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Subtle Topic Breakdown Bar (only when cart has questions) */}
          {topicDistribution.length > 0 && (
            <div className="space-y-1">
              <div
                className="flex h-1 w-full rounded-full overflow-hidden bg-[var(--bg-subtle)] gap-px"
                aria-label="Topic coverage breakdown"
              >
                {topicDistribution.map((t, idx) => {
                  const opacities = [1, 0.78, 0.58, 0.42, 0.28];
                  return (
                    <div
                      key={t.name}
                      title={`${t.name}: ${t.marks}m (${t.percent}%)`}
                      style={{
                        width: `${Math.max(4, t.percent)}%`,
                        backgroundColor: 'var(--subject-accent)',
                        opacity: opacities[idx % opacities.length],
                      }}
                    />
                  );
                })}
              </div>
              <p className="text-[10px] text-[var(--ink-muted)] truncate tabular-nums">
                {topicDistribution.map((t) => `${t.name} ${t.percent}%`).join(' · ')}
              </p>
            </div>
          )}

          {/* 2-Button Builder Row: Auto-Generate + Presets */}
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setIsSmartGenerateOpen(!isSmartGenerateOpen)}
              className={`h-8 px-2.5 rounded-md border text-xs font-medium flex items-center justify-center gap-1.5 transition-colors ${
                isSmartGenerateOpen
                  ? 'bg-[var(--bg-inset)] border-[var(--border-strong)] text-[var(--ink-primary)] font-semibold'
                  : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0 text-[var(--subject-accent)]" />
              <span>Auto-Generate</span>
              <ChevronDown
                className={`w-3 h-3 text-[var(--ink-muted)] transition-transform ${
                  isSmartGenerateOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setIsPresetsModalOpen(true)}
              className="h-8 px-2.5 rounded-md bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] font-medium text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <Award className="w-3.5 h-3.5 shrink-0 text-[var(--subject-accent)]" />
              <span>Presets</span>
            </button>
          </div>

          {/* Inline Collapsible Auto-Generate Panel */}
          {isSmartGenerateOpen && (
            <div className="pt-2.5 border-t border-[var(--border-hairline)] space-y-2.5">
              {!isMath && !isCS && (
                <div>
                  <div className="text-[11px] text-[var(--ink-muted)] font-medium mb-1">
                    Structure
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-[var(--bg-inset)] p-0.5 rounded-md border border-[var(--border-hairline)]">
                    {(
                      [
                        { id: 'authentic', label: 'Authentic' },
                        { id: 'theory_only', label: 'Theory' },
                        { id: 'mcq_sprint', label: 'MCQ' },
                      ] as const
                    ).map((struct) => (
                      <button
                        key={struct.id}
                        type="button"
                        onClick={() => setExamStructure(struct.id)}
                        className={`py-1 px-1 text-[11px] rounded text-center font-medium transition-colors ${
                          examStructure === struct.id
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {struct.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[11px] text-[var(--ink-muted)] font-medium mb-1">
                  Selection
                </div>
                <div className="grid grid-cols-3 gap-1 bg-[var(--bg-inset)] p-0.5 rounded-md border border-[var(--border-hairline)]">
                  {(
                    [
                      { id: 'balanced', label: 'Balanced' },
                      { id: 'review_first', label: 'Review' },
                      { id: 'unattempted_only', label: 'New Only' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setGenerateMode(m.id)}
                      className={`py-1 px-1 text-[11px] rounded text-center font-medium transition-colors ${
                        generateMode === m.id
                          ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] font-semibold'
                          : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={
                    totalCartMarks < targetMarks && totalCartMarks > 0
                      ? handleFillRemaining
                      : handleSmartGenerate
                  }
                  className="flex-1 h-8 px-3 rounded-md bg-[var(--action-primary-bg)] hover:bg-[var(--action-primary-hover)] text-[var(--action-primary-fg)] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>
                    {totalCartMarks < targetMarks && totalCartMarks > 0
                      ? `Fill Remaining (${targetMarks - totalCartMarks}m)`
                      : `Generate (${targetMarks}m)`}
                  </span>
                </button>
                {cartQuestions.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSmartGenerate}
                    title="Regenerate paper"
                    className="h-8 w-8 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] text-[var(--ink-secondary)] flex items-center justify-center transition-colors shrink-0"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {lastGeneratedInfo && (
                <p className="text-[11px] text-center font-mono tabular-nums text-[var(--ink-muted)]">
                  Generated {lastGeneratedInfo}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Zone 2: Spacious Selected Questions List */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-2 space-y-1 bg-[var(--bg-paper)]">
          {cartQuestions.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-8 text-[var(--ink-muted)]">
              <FileText className="w-6 h-6 text-[var(--ink-caption)] mb-2" />
              <p className="text-xs font-medium text-[var(--ink-secondary)]">
                No questions yet
              </p>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1 leading-relaxed">
                Add questions from the list or use Auto-Generate above.
              </p>
            </div>
          ) : (
            cartQuestions.map((q, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === cartQuestions.length - 1;
              const isPreviewed = previewQuestionId === q.id;
              const isDragging = draggedIndex === idx;
              const isDropTarget =
                dragOverIndex === idx && draggedIndex !== null && draggedIndex !== idx;
              const dropIndicatorClass = isDropTarget
                ? draggedIndex < idx
                  ? 'border-b-2 border-b-[var(--subject-accent)]'
                  : 'border-t-2 border-t-[var(--subject-accent)]'
                : '';
              const meta = getCambridgeMetadata(q);
              const qNum = formatQuestionNumber(q);

              return (
                <div
                  key={q.id}
                  draggable={true}
                  onDragStart={(e) => handleDragStart(e, idx)}
                  onDragOver={(e) => handleDragOver(e, idx)}
                  onDragEnter={(e) => handleDragEnter(e, idx)}
                  onDrop={(e) => handleDrop(e, idx)}
                  onDragEnd={handleDragEnd}
                  onClick={() => {
                    setPreviewQuestionId(q.id);
                    if (window.innerWidth < 1280) {
                      setMobileTab('preview');
                      setIsCartDrawerOpen(false);
                    }
                  }}
                  style={isPreviewed && !isDragging ? { borderLeftColor: 'var(--subject-accent)' } : undefined}
                  className={`group px-2 py-2 rounded-lg border-y border-r border-l-[3px] flex items-center justify-between gap-2 transition-colors cursor-pointer select-none ${
                    isDragging
                      ? 'opacity-50 border-dashed border-[var(--subject-accent)] bg-[var(--subject-bg)]'
                      : isPreviewed
                      ? 'bg-[var(--subject-bg)] border-y-[var(--subject-border)] border-r-[var(--subject-border)]'
                      : 'bg-[var(--bg-surface)] hover:bg-[var(--bg-inset)] border-y-[var(--border-hairline)] border-r-[var(--border-hairline)] border-l-transparent'
                  } ${dropIndicatorClass}`}
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                    <span
                      title="Drag to reorder"
                      className="text-[var(--ink-caption)] hover:text-[var(--ink-secondary)] cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono tabular-nums text-[11px] font-medium text-[var(--ink-muted)] w-4 text-right shrink-0">
                      {idx + 1}.
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono tabular-nums font-bold text-xs text-[var(--subject-accent)] shrink-0">
                          Q{qNum}
                        </span>
                        <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
                        <span className="font-mono tabular-nums text-[11px] font-medium text-[var(--ink-secondary)] shrink-0">
                          {q.marks ?? q.total_marks ?? 1}m
                        </span>
                        {isMath && meta.isNonCalc && (
                          <>
                            <span aria-hidden="true" className="text-[var(--border-strong)]">&middot;</span>
                            <span className="text-[11px] font-medium text-rose-700 dark:text-rose-400 truncate">
                              Non-Calc
                            </span>
                          </>
                        )}
                      </div>
                      <p
                        className="text-[10.5px] text-[var(--ink-secondary)] truncate mt-0.5"
                        title={q.subtopic || q.topic}
                      >
                        {q.subtopic || q.topic}
                      </p>
                      <p className="text-[10px] text-[var(--ink-muted)] truncate tabular-nums">
                        <span className="font-mono">{meta.paperLabel}</span>
                        {meta.seriesTag && <> &middot; <span className="font-mono">{meta.seriesTag}</span></>}
                        {meta.year && meta.seriesTag !== String(meta.year) && <> ({meta.year})</>}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-0.5 shrink-0 opacity-70 group-hover:opacity-100 transition-opacity"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      disabled={isFirst}
                      onClick={() => handleMoveUp(idx)}
                      aria-label="Move question up"
                      title="Move up"
                      className="p-1 rounded hover:bg-[var(--bg-inset)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-25 disabled:pointer-events-none"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={isLast}
                      onClick={() => handleMoveDown(idx)}
                      aria-label="Move question down"
                      title="Move down"
                      className="p-1 rounded hover:bg-[var(--bg-inset)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] disabled:opacity-25 disabled:pointer-events-none"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveFromCart(q.id)}
                      aria-label="Remove question"
                      title="Remove"
                      className="p-1 rounded hover:bg-rose-500/15 text-[var(--ink-muted)] hover:text-rose-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Zone 3: Compact Footer with Collapsible PDF Options */}
        <div className="px-3.5 py-3 pb-24 sm:pb-8 xl:pb-3 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] space-y-2 shrink-0">
          {/* Collapsible PDF Options Disclosure */}
          <div>
            <button
              type="button"
              onClick={() => setIsExportOptionsOpen((prev) => !prev)}
              className="w-full flex items-center justify-between py-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors"
            >
              <span className="font-medium">PDF options</span>
              <span className="inline-flex items-center gap-1 font-mono text-[10.5px]">
                <span>
                  {includeFormalHeader
                    ? 'Exam cover'
                    : includeHeaderFooter
                    ? 'Worksheet'
                    : 'Pure questions'}
                </span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${isExportOptionsOpen ? 'rotate-180' : ''}`}
                />
              </span>
            </button>

            {isExportOptionsOpen && (
              <div className="mt-1.5 pt-2 pb-1 border-t border-[var(--border-hairline)] space-y-1.5">
                <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={includeHeaderFooter}
                    onChange={(e) => setIncludeHeaderFooter(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-slate-900 dark:accent-white shrink-0"
                  />
                  <span>Header &amp; page footer</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={includeFormalHeader}
                    onChange={(e) => setIncludeFormalHeader(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-slate-900 dark:accent-white shrink-0"
                  />
                  <span>Formal cover page</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer text-[11px] text-[var(--ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={includeSourceTags}
                    onChange={(e) => setIncludeSourceTags(e.target.checked)}
                    className="w-3.5 h-3.5 rounded accent-slate-900 dark:accent-white shrink-0"
                  />
                  <span>Question source tags</span>
                </label>
              </div>
            )}
          </div>

          {exportStatus && (
            <div className="text-[11px] text-center text-[var(--subject-accent)] font-medium">
              {exportStatus}
            </div>
          )}

          {/* Primary Actions */}
          <button
            type="button"
            disabled={cartQuestions.length === 0}
            onClick={() => setIsSittingModalOpen(true)}
            className="w-full flex items-center justify-center gap-2 h-8 px-3 rounded-md bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white font-semibold text-xs transition-colors disabled:opacity-40 disabled:pointer-events-none"
          >
            <PlayCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Sit Mock Exam ({formatDuration(targetTimeMinutes)})</span>
          </button>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={cartQuestions.length === 0 || isExportingQP || isExportingMS}
              onClick={handleExportQP}
              className="flex items-center justify-center gap-1.5 h-8 px-2 rounded-md bg-[var(--action-primary-bg)] hover:bg-[var(--action-primary-hover)] text-[var(--action-primary-fg)] font-semibold text-xs transition-colors disabled:opacity-40 disabled:pointer-events-none"
            >
              <Printer className="w-3.5 h-3.5 shrink-0" />
              <span>Export QP</span>
            </button>

            <button
              type="button"
              disabled={cartQuestions.length === 0 || isExportingQP || isExportingMS}
              onClick={handleExportMS}
              className="flex items-center justify-center gap-1.5 h-8 px-2 rounded-md bg-[var(--bg-inset)] hover:bg-[var(--bg-subtle)] text-emerald-700 dark:text-emerald-300 font-semibold text-xs border border-[var(--border-hairline)] hover:border-emerald-500/40 transition-colors disabled:opacity-40 disabled:pointer-events-none"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Export MS</span>
            </button>
          </div>
        </div>
      </aside>
      </div>

      {/* Official Cambridge Full Paper Presets Modal */}
      <FullPaperPresetsModal
        isOpen={isPresetsModalOpen}
        onClose={() => setIsPresetsModalOpen(false)}
        presets={officialPresets}
        selectedPresetId={selectedPresetId}
        onApplyPreset={handleApplyPreset}
        accentClasses={accentClasses}
      />

      {/* In-Browser Exam Sitting Modal */}
      <MockSittingModal
        isOpen={isSittingModalOpen}
        onClose={() => setIsSittingModalOpen(false)}
        title={testTitle || DEFAULT_EXAM_TITLES[activeSubject]}
        questions={cartQuestions}
        durationMinutes={targetTimeMinutes}
        subject={activeSubject}
      />

      {/* Generator Relaxed Constraint / Closest Marks Warning Toast */}
      {generatorWarning && (
        <div
          role="alert"
          aria-live="polite"
          className={`fixed ${
            showUndoToast && cartUndoStack.length > 0 ? 'bottom-16' : 'bottom-5'
          } left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[var(--bg-surface)] text-[var(--ink-primary)] text-xs font-medium shadow-[var(--shadow-popover)] border border-amber-500/40 max-w-md`}
        >
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span className="truncate">{generatorWarning}</span>
          <button
            type="button"
            onClick={() => setGeneratorWarning(null)}
            aria-label="Dismiss warning notification"
            className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors ml-1 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 5-Second Cart Destruction Protection Undo Toast */}
      {showUndoToast && cartUndoStack.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)] text-xs font-medium shadow-[var(--shadow-popover)] border border-[var(--border-strong)] animate-in fade-in slide-in-from-bottom-3 duration-150"
        >
          <span>Cart replaced —</span>
          <button
            type="button"
            onClick={handleUndoCartReplace}
            className="px-2.5 py-1 rounded-lg bg-[var(--subject-accent)] text-white font-semibold transition-opacity hover:opacity-90 active:scale-95"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => setShowUndoToast(false)}
            aria-label="Dismiss undo notification"
            className="opacity-75 hover:opacity-100 transition-opacity"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default TestMakerPage;
