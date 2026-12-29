import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { QuestionItem, FilterState, ViewMode, AppView, Subject, SyllabusEra } from './types';
import { AppNavbar } from './components/AppNavbar';
import { TopBar } from './components/TopBar';
import { buildStaticSubtopicHierarchy } from './constants/taxonomy';
import { getQuestionType } from './utils/questionClassification';
import { QuestionList, sortQuestionsLatestFirst, getCambridgeMetadata } from './components/QuestionList';
import { CanvasErrorBoundary } from './components/CanvasErrorBoundary';
import { AmbientBackground } from './components/AmbientBackground';
import { DataBookletDrawer } from './components/DataBookletDrawer';
import { AuthModal } from './components/AuthModal';
import { CommandPalette } from './components/CommandPalette';
import { useAuth } from './context/AuthContext';
import { useProgress } from './context/ProgressContext';
import { useTheme } from './context/ThemeContext';
import { Loader2 } from 'lucide-react';
import { Analytics } from '@vercel/analytics/react';

// Route-level code-splitting for large views
const HomePage = React.lazy(() => import('./components/HomePage').then((m) => ({ default: m.HomePage })));
const TestMakerPage = React.lazy(() => import('./components/TestMakerPage').then((m) => ({ default: m.TestMakerPage })));
const SplitViewer = React.lazy(() => import('./components/SplitViewer').then((m) => ({ default: m.SplitViewer })));

const ViewLoadingFallback: React.FC = () => (
  <div className="flex-1 flex flex-col items-center justify-center p-12 text-[var(--ink-muted)] gap-3">
    <Loader2 className="w-7 h-7 animate-spin" style={{ color: 'var(--subject-accent)' }} />
    <span className="text-xs font-medium">Loading view...</span>
  </div>
);

// URL hash router helper: parses view, optional ?q=question_id, and active filter search params
const parseHashRoute = (): {
  view: AppView;
  questionId: string | null;
  urlFilters: Partial<FilterState>;
} => {
  try {
    const fullHash = window.location.hash || '';
    const [hashPath, hashQuery] = fullHash.split('?');
    const lowerPath = (hashPath || '').toLowerCase();

    let view: AppView = 'home';
    if (lowerPath.includes('math') && (lowerPath.includes('test-maker') || lowerPath.includes('testmaker'))) {
      view = 'mathematics-test-maker';
    } else if (lowerPath.includes('math')) {
      view = 'mathematics-topical';
    } else if (lowerPath.includes('phys') && (lowerPath.includes('test-maker') || lowerPath.includes('testmaker'))) {
      view = 'physics-test-maker';
    } else if (lowerPath.includes('phys')) {
      view = 'physics-topical';
    } else if (lowerPath.includes('bio') && (lowerPath.includes('test-maker') || lowerPath.includes('testmaker'))) {
      view = 'biology-test-maker';
    } else if (lowerPath.includes('bio')) {
      view = 'biology-topical';
    } else if ((lowerPath.includes('computer-science') || lowerPath.includes('/cs/')) && (lowerPath.includes('test-maker') || lowerPath.includes('testmaker'))) {
      view = 'computer-science-test-maker';
    } else if (lowerPath.includes('computer-science') || lowerPath.includes('/cs/')) {
      view = 'computer-science-topical';
    } else if (lowerPath.includes('chem') && (lowerPath.includes('test-maker') || lowerPath.includes('testmaker'))) {
      view = 'chemistry-test-maker';
    } else if (lowerPath.includes('chem')) {
      view = 'chemistry-topical';
    } else if (lowerPath.includes('test-maker') || lowerPath.includes('testmaker')) {
      view = 'mathematics-test-maker';
    } else if (lowerPath.includes('topical')) {
      view = 'mathematics-topical';
    }

    let questionId: string | null = null;
    const urlFilters: Partial<FilterState> = {};

    if (hashQuery) {
      const params = new URLSearchParams(hashQuery);
      questionId = params.get('q');

      const paperParam = params.get('paper');
      if (paperParam) {
        const units = paperParam
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => (p.toLowerCase().startsWith('paper') ? p.toLowerCase() : `paper${p}`));
        if (units.length > 0) {
          urlFilters.selectedUnits = units;
          if (!params.get('tier') && units.some((u) => u === 'paper1' || u === 'paper3')) {
            urlFilters.selectedTier = 'all';
          }
        }
      }

      const subtopicParams = params.getAll('subtopic');
      if (subtopicParams.length > 0) {
        const subs = subtopicParams
          .flatMap((s) => s.split('|'))
          .map((s) => s.trim())
          .filter(Boolean);
        if (subs.length > 0) {
          urlFilters.selectedSubtopics = subs;
        }
      }

      const typeParam = params.get('type');
      if (typeParam === 'mcq' || typeParam === 'theory' || typeParam === 'all') {
        urlFilters.questionType = typeParam;
      }

      const obsParam = params.get('obsolete');
      if (obsParam === 'show' || obsParam === 'true' || obsParam === '1') {
        urlFilters.hideObsolete = false;
      } else if (obsParam === 'hide' || obsParam === 'false' || obsParam === '0') {
        urlFilters.hideObsolete = true;
      }

      const tierParam = params.get('tier');
      if (tierParam === 'core' || tierParam === 'extended' || tierParam === 'practical' || tierParam === 'all') {
        urlFilters.selectedTier = tierParam;
      }

      const yearParam = params.get('year');
      if (yearParam) {
        const yrs = yearParam.split(',').map((y) => y.trim()).filter(Boolean);
        if (yrs.length > 0) urlFilters.selectedYears = yrs;
      }

      const seriesParam = params.get('series');
      if (seriesParam) {
        const srs = seriesParam.split(',').map((s) => s.trim()).filter(Boolean);
        if (srs.length > 0) urlFilters.selectedSeries = srs;
      }

      const variantParam = params.get('variant');
      if (variantParam === '1' || variantParam === '2' || variantParam === '3') {
        urlFilters.variant = Number(variantParam) as 1 | 2 | 3;
      }

      const statusParam = params.get('status');
      if (statusParam === 'unattempted' || statusParam === 'review' || statusParam === 'mastered') {
        urlFilters.statusFilter = statusParam;
      }

      const bookmarkedParam = params.get('bookmarked');
      if (bookmarkedParam === '1' || bookmarkedParam === 'true') {
        urlFilters.bookmarkedOnly = true;
      }

      const searchParam = params.get('search');
      if (searchParam) {
        urlFilters.searchQuery = searchParam;
      }

      const eraParam = params.get('era');
      if (eraParam === '2025-2028' || eraParam === '2019-2024' || eraParam === '2020-2024' || eraParam === 'all') {
        urlFilters.syllabusEra = eraParam;
      }
    }

    return { view, questionId, urlFilters };
  } catch {
    return { view: 'home', questionId: null, urlFilters: {} };
  }
};

// Helper to normalize raw JSON questions to unified QuestionItem format with strict null safety
const normalizeQuestions = (data: unknown[]): QuestionItem[] => {
  if (!Array.isArray(data)) return [];
  return data.map((raw) => {
    const q = (raw || {}) as Partial<QuestionItem>;
    const qNum =
      q.questionNumber ??
      (q.question_number !== undefined
        ? String(q.question_number)
        : q.id
        ? q.id.split('_').pop()?.replace(/^q/i, '') || '1'
        : '1');
    const qImg =
      q.questionImagePath ||
      q.question_image_url ||
      q.question_image ||
      q.image ||
      q.image_url ||
      q.crop_path ||
      (q.id ? `/output/${q.subject || '0580'}/questions/${q.id}.png` : '');
    const msImg =
      q.markSchemeImagePath ||
      q.mark_scheme_image_url ||
      q.mark_scheme_image ||
      q.ms_image ||
      q.ms_image_url ||
      q.ms_crop_path ||
      (q.id ? `/output/${q.subject || '0580'}/mark_schemes/${q.id.replace('_qp_', '_ms_')}.png` : '');
    const totalMarks = Number(q.marks ?? q.total_marks ?? 1) || 1;
    const subtopics = Array.isArray(q.subtopics) && q.subtopics.length > 0
      ? q.subtopics
      : q.subtopic
      ? [q.subtopic]
      : [];

    return {
      ...q,
      id: q.id || '',
      paperId: q.paperId || q.paper_id || (q.id ? q.id.split('_').slice(0, 4).join('_') : ''),
      unit: q.unit || q.topic || '',
      unitCode: q.unitCode || q.subject || '',
      year: Number(q.year) || 2024,
      series: q.series || 's',
      questionNumber: String(qNum),
      parentQuestion: q.parentQuestion || q.parent_question || String(qNum),
      parent_question_id: q.parent_question_id || q.parent_question,
      subPart: q.subPart || q.subpart || '',
      marks: totalMarks,
      total_marks: totalMarks,
      topic: q.topic || 'General',
      subtopic: q.subtopic || subtopics[0] || q.topic || 'General',
      subtopics,
      is_obsolete: Boolean(q.is_obsolete ?? q.obsolete),
      obsolete: Boolean(q.is_obsolete ?? q.obsolete),
      obsolete_reason: q.obsolete_reason ?? null,
      calculator_allowed: q.calculator_allowed ?? q.calculator ?? true,
      hasStem: Boolean(q.hasStem),
      stemSummary: q.stemSummary ?? null,
      questionImagePath: qImg,
      markSchemeImagePath: msImg || null,
    };
  });
};

const createDefaultFilters = (syllabusEra: SyllabusEra = 'all'): FilterState => ({
  syllabusEra,
  hideObsolete: true,
  selectedTier: 'extended',
  variant: 'all',
  selectedUnits: [],
  selectedSubtopics: [],
  selectedYears: [],
  selectedSeries: [],
  searchQuery: '',
  statusFilter: 'all',
  questionType: 'all',
  bookmarkedOnly: false,
});

const getSubjectFromView = (view: AppView): Subject => {
  if (view.startsWith('physics')) return 'physics';
  if (view.startsWith('biology')) return 'biology';
  if (view.startsWith('computer-science')) return 'computer-science';
  if (view.startsWith('chemistry')) return 'chemistry';
  return 'mathematics';
};

const isValidUnitForSubject = (unit: string, subject: Subject): boolean => {
  const numMatch = unit.match(/(\d+)/);
  if (!numMatch) return false;
  const num = Number(numMatch[1]);
  if (subject === 'computer-science') return num === 1 || num === 2;
  if (subject === 'mathematics') return num >= 1 && num <= 4;
  return num === 1 || num === 2 || num === 3 || num === 4 || num === 6;
};

export const App: React.FC = () => {
  const [mathQuestions, setMathQuestions] = useState<QuestionItem[] | null>(null);
  const [physQuestions, setPhysQuestions] = useState<QuestionItem[] | null>(null);
  const [chemQuestions, setChemQuestions] = useState<QuestionItem[] | null>(null);
  const [bioQuestions, setBioQuestions] = useState<QuestionItem[] | null>(null);
  const [csQuestions, setCsQuestions] = useState<QuestionItem[] | null>(null);

  const [loadingSubject, setLoadingSubject] = useState<Subject | null>(null);
  const [datasetError, setDatasetError] = useState<string | null>(null);
  const [isDataBookletOpen, setIsDataBookletOpen] = useState<boolean>(false);
  const [isDataBookletExpanded, setIsDataBookletExpanded] = useState<boolean>(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);

  const initialRoute = useRef(parseHashRoute());
  const [currentView, setCurrentView] = useState<AppView>(initialRoute.current.view);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(initialRoute.current.questionId);

  const activeSubject: Subject = useMemo(() => {
    if (currentView.startsWith('physics')) return 'physics';
    if (currentView.startsWith('chemistry')) return 'chemistry';
    if (currentView.startsWith('biology')) return 'biology';
    if (currentView.startsWith('computer-science')) return 'computer-science';
    if (currentView.startsWith('mathematics')) return 'mathematics';
    // Persisted or default
    try {
      const saved = localStorage.getItem('cambridge_active_subject') as Subject;
      if (saved && ['mathematics', 'physics', 'chemistry', 'biology', 'computer-science'].includes(saved)) {
        return saved;
      }
    } catch {}
    return 'mathematics';
  }, [currentView]);

  const { setSubjectTheme } = useTheme();
  useEffect(() => {
    setSubjectTheme(activeSubject);
    try {
      localStorage.setItem('cambridge_active_subject', activeSubject);
    } catch {}
  }, [activeSubject, setSubjectTheme]);

  const handleNavigate = useCallback((view: AppView) => {
    const nextSubject: Subject = view === 'home' ? activeSubject : getSubjectFromView(view);
    const isSameSubject = nextSubject === activeSubject;
    const targetQ = isSameSubject ? selectedQuestionId : null;

    if (!isSameSubject) {
      prevSubjectRef.current = nextSubject;
      setActiveTab('all');
      setFilters((prev) => createDefaultFilters(prev.syllabusEra || 'all'));
      setSelectedQuestionId(null);
    }

    setCurrentView(view);

    if (view === 'mathematics-topical') {
      window.location.hash = targetQ ? `#/mathematics/topical?q=${encodeURIComponent(targetQ)}` : '#/mathematics/topical';
    } else if (view === 'mathematics-test-maker') {
      window.location.hash = '#/mathematics/test-maker';
    } else if (view === 'physics-topical') {
      window.location.hash = targetQ ? `#/physics/topical?q=${encodeURIComponent(targetQ)}` : '#/physics/topical';
    } else if (view === 'physics-test-maker') {
      window.location.hash = '#/physics/test-maker';
    } else if (view === 'chemistry-topical') {
      window.location.hash = targetQ ? `#/chemistry/topical?q=${encodeURIComponent(targetQ)}` : '#/chemistry/topical';
    } else if (view === 'chemistry-test-maker') {
      window.location.hash = '#/chemistry/test-maker';
    } else if (view === 'biology-topical') {
      window.location.hash = targetQ ? `#/biology/topical?q=${encodeURIComponent(targetQ)}` : '#/biology/topical';
    } else if (view === 'biology-test-maker') {
      window.location.hash = '#/biology/test-maker';
    } else if (view === 'computer-science-topical') {
      window.location.hash = targetQ ? `#/computer-science/topical?q=${encodeURIComponent(targetQ)}` : '#/computer-science/topical';
    } else if (view === 'computer-science-test-maker') {
      window.location.hash = '#/computer-science/test-maker';
    } else {
      window.location.hash = '#/';
    }
  }, [activeSubject, selectedQuestionId]);

  // Listen to popstate / hashchange for browser back and forward navigation
  useEffect(() => {
    const handleHashChange = () => {
      const { view, questionId, urlFilters } = parseHashRoute();
      const nextSubject = view === 'home' ? prevSubjectRef.current : getSubjectFromView(view);
      const subjectChanged = view !== 'home' && nextSubject !== prevSubjectRef.current;

      if (subjectChanged) {
        prevSubjectRef.current = nextSubject;
        setActiveTab(urlFilters.bookmarkedOnly ? 'bookmarked' : 'all');
        setSelectedQuestionId(questionId);
      } else if (questionId) {
        setSelectedQuestionId(questionId);
      }

      setCurrentView((prev) => (prev !== view ? view : prev));

      if (subjectChanged || Object.keys(urlFilters).length > 0) {
        const sanitizedFilters: Partial<FilterState> = { ...urlFilters };
        if (sanitizedFilters.selectedUnits) {
          sanitizedFilters.selectedUnits = sanitizedFilters.selectedUnits.filter((u) =>
            isValidUnitForSubject(u, nextSubject)
          );
        }

        setFilters((prev) => ({
          ...(subjectChanged ? createDefaultFilters(prev.syllabusEra || 'all') : prev),
          ...sanitizedFilters,
        }));
        if (urlFilters.bookmarkedOnly !== undefined) {
          setActiveTab(urlFilters.bookmarkedOnly ? 'bookmarked' : 'all');
        }
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Dynamic Browser Tab Title
  useEffect(() => {
    if (currentView === 'mathematics-topical') {
      document.title = 'Mathematics 0580 Topicals | Cambridge IGCSE';
    } else if (currentView === 'mathematics-test-maker') {
      document.title = 'Mathematics 0580 Mock Builder | Cambridge IGCSE';
    } else if (currentView === 'physics-topical') {
      document.title = 'Physics 0625 Topicals | Cambridge IGCSE';
    } else if (currentView === 'physics-test-maker') {
      document.title = 'Physics 0625 Mock Builder | Cambridge IGCSE';
    } else if (currentView === 'chemistry-topical') {
      document.title = 'Chemistry 0620 Topicals | Cambridge IGCSE';
    } else if (currentView === 'chemistry-test-maker') {
      document.title = 'Chemistry 0620 Mock Builder | Cambridge IGCSE';
    } else if (currentView === 'biology-topical') {
      document.title = 'Biology 0610 Topicals | Cambridge IGCSE';
    } else if (currentView === 'biology-test-maker') {
      document.title = 'Biology 0610 Mock Builder | Cambridge IGCSE';
    } else if (currentView === 'computer-science-topical') {
      document.title = 'Computer Science 0478 Topicals | Cambridge IGCSE';
    } else if (currentView === 'computer-science-test-maker') {
      document.title = 'Computer Science 0478 Mock Builder | Cambridge IGCSE';
    } else {
      document.title = 'Cambridge IGCSE Topicals | Interactive Workspace & Mock Builder';
    }
  }, [currentView]);

  const questions = useMemo(() => {
    if (activeSubject === 'mathematics') return mathQuestions || [];
    if (activeSubject === 'physics') return physQuestions || [];
    if (activeSubject === 'chemistry') return chemQuestions || [];
    if (activeSubject === 'biology') return bioQuestions || [];
    if (activeSubject === 'computer-science') return csQuestions || [];
    return mathQuestions || [];
  }, [activeSubject, mathQuestions, physQuestions, chemQuestions, bioQuestions, csQuestions]);

  // Persist viewMode across page reloads (defaults to 'question-only' for anti-spoil practice)
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem('igcse_view_mode');
      if (saved === 'split') return 'split';
      if (saved === 'question-only' || saved === 'question') return 'question-only';
      if (saved === 'ms-only' || saved === 'mark_scheme') return 'ms-only';
    } catch {}
    return 'question-only';
  });

  useEffect(() => {
    try {
      localStorage.setItem('igcse_view_mode', viewMode);
    } catch {}
  }, [viewMode]);

  // Cloud-synced bookmarks and question statuses from ProgressContext
  const { 
    bookmarks, 
    questionStatuses, 
    toggleBookmark, 
    cycleQuestionStatus 
  } = useProgress();
  const { isAuthModalOpen, closeAuthModal } = useAuth();

  // Persisted custom test maker carts separated by subject (key: igcse_quiz_carts)
  const [subjectCarts, setSubjectCarts] = useState<Record<Subject, string[]>>(() => {
    const fallback: Record<Subject, string[]> = {
      mathematics: [],
      physics: [],
      chemistry: [],
      biology: [],
      'computer-science': [],
    };
    try {
      const legacyMath = localStorage.getItem('cambridge_math_test_cart');
      const legacyPhys = localStorage.getItem('cambridge_phys_test_cart');
      const legacyChem = localStorage.getItem('cambridge_chem_test_cart');
      const legacyBio = localStorage.getItem('cambridge_bio_test_cart');
      const legacyCs = localStorage.getItem('cambridge_cs_test_cart');
      if (legacyMath) fallback.mathematics = JSON.parse(legacyMath) || [];
      if (legacyPhys) fallback.physics = JSON.parse(legacyPhys) || [];
      if (legacyChem) fallback.chemistry = JSON.parse(legacyChem) || [];
      if (legacyBio) fallback.biology = JSON.parse(legacyBio) || [];
      if (legacyCs) fallback['computer-science'] = JSON.parse(legacyCs) || [];

      const savedMap = localStorage.getItem('igcse_quiz_carts');
      if (savedMap) {
        const parsed = JSON.parse(savedMap);
        if (parsed && typeof parsed === 'object') {
          return {
            mathematics: Array.isArray(parsed.mathematics) ? parsed.mathematics : fallback.mathematics,
            physics: Array.isArray(parsed.physics) ? parsed.physics : fallback.physics,
            chemistry: Array.isArray(parsed.chemistry) ? parsed.chemistry : fallback.chemistry,
            biology: Array.isArray(parsed.biology) ? parsed.biology : fallback.biology,
            'computer-science': Array.isArray(parsed['computer-science'])
              ? parsed['computer-science']
              : fallback['computer-science'],
          };
        }
      }
    } catch {
      // Ignore storage parse errors
    }
    return fallback;
  });

  const testCart = subjectCarts[activeSubject] || [];

  const [mathTestTitle, setMathTestTitle] = useState<string>(() => {
    try {
      return localStorage.getItem('cambridge_math_test_title') || 'Custom Maths 0580 Mock Exam';
    } catch {
      return 'Custom Maths 0580 Mock Exam';
    }
  });

  const [physTestTitle, setPhysTestTitle] = useState<string>(() => {
    try {
      return localStorage.getItem('cambridge_phys_test_title') || 'Custom Physics 0625 Mock Exam';
    } catch {
      return 'Custom Physics 0625 Mock Exam';
    }
  });

  const [chemTestTitle, setChemTestTitle] = useState<string>(() => {
    try {
      return localStorage.getItem('cambridge_chem_test_title') || 'Custom Chemistry 0620 Mock Exam';
    } catch {
      return 'Custom Chemistry 0620 Mock Exam';
    }
  });

  const [bioTestTitle, setBioTestTitle] = useState<string>(() => {
    try {
      return localStorage.getItem('cambridge_bio_test_title') || 'Custom Biology 0610 Mock Exam';
    } catch {
      return 'Custom Biology 0610 Mock Exam';
    }
  });

  const [csTestTitle, setCsTestTitle] = useState<string>(() => {
    try {
      return localStorage.getItem('cambridge_cs_test_title') || 'Custom Computer Science 0478 Mock Exam';
    } catch {
      return 'Custom Computer Science 0478 Mock Exam';
    }
  });

  const testTitle = activeSubject === 'physics'
    ? physTestTitle
    : activeSubject === 'chemistry'
    ? chemTestTitle
    : activeSubject === 'biology'
    ? bioTestTitle
    : activeSubject === 'computer-science'
    ? csTestTitle
    : mathTestTitle;

  const setTestTitle = useCallback((title: string) => {
    if (activeSubject === 'physics') {
      setPhysTestTitle(title);
    } else if (activeSubject === 'chemistry') {
      setChemTestTitle(title);
    } else if (activeSubject === 'biology') {
      setBioTestTitle(title);
    } else if (activeSubject === 'computer-science') {
      setCsTestTitle(title);
    } else {
      setMathTestTitle(title);
    }
  }, [activeSubject]);

  useEffect(() => {
    try {
      localStorage.setItem('igcse_quiz_carts', JSON.stringify(subjectCarts));
      localStorage.setItem('cambridge_math_test_cart', JSON.stringify(subjectCarts.mathematics));
      localStorage.setItem('cambridge_phys_test_cart', JSON.stringify(subjectCarts.physics));
      localStorage.setItem('cambridge_chem_test_cart', JSON.stringify(subjectCarts.chemistry));
      localStorage.setItem('cambridge_bio_test_cart', JSON.stringify(subjectCarts.biology));
      localStorage.setItem('cambridge_cs_test_cart', JSON.stringify(subjectCarts['computer-science']));
    } catch {
      // Ignore storage quota errors
    }
  }, [subjectCarts]);

  useEffect(() => {
    localStorage.setItem('cambridge_math_test_title', mathTestTitle);
  }, [mathTestTitle]);

  useEffect(() => {
    localStorage.setItem('cambridge_phys_test_title', physTestTitle);
  }, [physTestTitle]);

  useEffect(() => {
    localStorage.setItem('cambridge_chem_test_title', chemTestTitle);
  }, [chemTestTitle]);

  useEffect(() => {
    localStorage.setItem('cambridge_bio_test_title', bioTestTitle);
  }, [bioTestTitle]);

  useEffect(() => {
    localStorage.setItem('cambridge_cs_test_title', csTestTitle);
  }, [csTestTitle]);

  const handleAddToCart = useCallback((id: string) => {
    setSubjectCarts((prev) => {
      const current = prev[activeSubject] || [];
      if (current.includes(id)) return prev;
      return { ...prev, [activeSubject]: [...current, id] };
    });
  }, [activeSubject]);

  const handleRemoveFromCart = useCallback((id: string) => {
    setSubjectCarts((prev) => {
      const current = prev[activeSubject] || [];
      return { ...prev, [activeSubject]: current.filter((item) => item !== id) };
    });
  }, [activeSubject]);

  const handleClearCart = useCallback(() => {
    setSubjectCarts((prev) => ({ ...prev, [activeSubject]: [] }));
  }, [activeSubject]);

  const handleReorderCart = useCallback((newIds: string[]) => {
    setSubjectCarts((prev) => ({ ...prev, [activeSubject]: newIds }));
  }, [activeSubject]);

  // On-demand dataset loading per active subject (avoids fetching all concurrently on cold start)
  useEffect(() => {
    if (currentView === 'home') {
      return;
    }

    let isMounted = true;

    if (activeSubject === 'mathematics' && !mathQuestions) {
      setLoadingSubject('mathematics');
      setDatasetError(null);
      fetch('/dataset_math.json')
        .then((res) => {
          if (!res.ok) throw new Error(`Failed to load Mathematics dataset: ${res.statusText}`);
          return res.json();
        })
        .then((data: unknown[]) => {
          if (isMounted) {
            const normalized = normalizeQuestions(data);
            setMathQuestions([...normalized].sort(sortQuestionsLatestFirst));
            setLoadingSubject(null);
          }
        })
        .catch((err) => {
          if (isMounted) {
            setDatasetError(err.message || 'Failed to load Mathematics dataset');
            setLoadingSubject(null);
          }
        });
    } else if (activeSubject === 'physics' && !physQuestions) {
      setLoadingSubject('physics');
      setDatasetError(null);
      fetch('/dataset_physics.json')
        .then((res) => {
          if (!res.ok) throw new Error(`Failed to load Physics dataset: ${res.statusText}`);
          return res.json();
        })
        .then((data: unknown[]) => {
          if (isMounted) {
            const normalized = normalizeQuestions(data);
            setPhysQuestions([...normalized].sort(sortQuestionsLatestFirst));
            setLoadingSubject(null);
          }
        })
        .catch((err) => {
          if (isMounted) {
            setDatasetError(err.message || 'Failed to load Physics dataset');
            setLoadingSubject(null);
          }
        });
    } else if (activeSubject === 'chemistry' && !chemQuestions) {
      setLoadingSubject('chemistry');
      setDatasetError(null);
      fetch('/dataset_chemistry.json')
        .then((res) => {
          if (!res.ok) return [];
          return res.json();
        })
        .then((data: unknown[]) => {
          if (isMounted) {
            const normalized = normalizeQuestions(data);
            setChemQuestions([...normalized].sort(sortQuestionsLatestFirst));
            setLoadingSubject(null);
          }
        })
        .catch(() => {
          if (isMounted) {
            setChemQuestions([]);
            setLoadingSubject(null);
          }
        });
    } else if (activeSubject === 'biology' && !bioQuestions) {
      setLoadingSubject('biology');
      setDatasetError(null);
      fetch('/dataset_biology.json')
        .then((res) => {
          if (!res.ok) return [];
          return res.json();
        })
        .then((data: unknown[]) => {
          if (isMounted) {
            const normalized = normalizeQuestions(data);
            setBioQuestions([...normalized].sort(sortQuestionsLatestFirst));
            setLoadingSubject(null);
          }
        })
        .catch(() => {
          if (isMounted) {
            setBioQuestions([]);
            setLoadingSubject(null);
          }
        });
    } else if (activeSubject === 'computer-science' && !csQuestions) {
      setLoadingSubject('computer-science');
      setDatasetError(null);
      fetch('/dataset_cs.json')
        .then((res) => {
          if (!res.ok) return [];
          return res.json();
        })
        .then((data: unknown[]) => {
          if (isMounted) {
            const normalized = normalizeQuestions(data);
            setCsQuestions([...normalized].sort(sortQuestionsLatestFirst));
            setLoadingSubject(null);
          }
        })
        .catch(() => {
          if (isMounted) {
            setCsQuestions([]);
            setLoadingSubject(null);
          }
        });
    }

    return () => {
      isMounted = false;
    };
  }, [activeSubject, currentView, mathQuestions, physQuestions, chemQuestions, bioQuestions, csQuestions]);

  // Active drawer tab: 'all' | 'bookmarked'
  const [activeTab, setActiveTab] = useState<'all' | 'bookmarked'>(
    initialRoute.current.urlFilters.bookmarkedOnly ? 'bookmarked' : 'all'
  );

  // Responsive question list drawer state (< 1024px)
  const [isQuestionDrawerOpen, setIsQuestionDrawerOpen] = useState<boolean>(false);

  // Filter state for Cambridge IGCSE topical explorer (hydrated from URL search params on initial load)
  const [filters, setFilters] = useState<FilterState>(() => {
    const savedEra = (localStorage.getItem('cambridge_math_era') as SyllabusEra) || 'all';
    const uf = initialRoute.current.urlFilters;
    return {
      syllabusEra: uf.syllabusEra ?? savedEra,
      hideObsolete: uf.hideObsolete ?? true,
      selectedTier: uf.selectedTier ?? 'extended',
      variant: uf.variant ?? 'all',
      selectedUnits: uf.selectedUnits ?? [],
      selectedSubtopics: uf.selectedSubtopics ?? [],
      selectedYears: uf.selectedYears ?? [],
      selectedSeries: uf.selectedSeries ?? [],
      searchQuery: uf.searchQuery ?? '',
      statusFilter: uf.statusFilter ?? 'all',
      questionType: uf.questionType ?? 'all',
      bookmarkedOnly: uf.bookmarkedOnly ?? false,
    };
  });

  // Ensure that if initial URL specifies ?q=questionId, filters do not hide that question on load
  const initialQuestionEnsuredRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedQuestionId || questions.length === 0) return;
    if (initialQuestionEnsuredRef.current === selectedQuestionId) return;
    const targetQ = questions.find((q) => q.id === selectedQuestionId);
    if (!targetQ) return;
    initialQuestionEnsuredRef.current = selectedQuestionId;

    const meta = getCambridgeMetadata(targetQ);
    setFilters((prev) => {
      let changed = false;
      const next = { ...prev };
      if (meta.isObsolete && prev.hideObsolete !== false) {
        next.hideObsolete = false;
        changed = true;
      }
      if (
        prev.selectedTier === 'extended' &&
        (meta.tier === 'core' || meta.paperNum === 1 || meta.paperNum === 3)
      ) {
        next.selectedTier = 'all';
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [questions, selectedQuestionId]);

  // Sync active filters and selected question ID to URL hash search params in topical view
  useEffect(() => {
    if (!currentView.endsWith('-topical')) return;
    if (prevSubjectRef.current !== activeSubject) return;

    const basePath = currentView === 'mathematics-topical'
      ? '#/mathematics/topical'
      : currentView === 'physics-topical'
      ? '#/physics/topical'
      : currentView === 'biology-topical'
      ? '#/biology/topical'
      : currentView === 'computer-science-topical'
      ? '#/computer-science/topical'
      : '#/chemistry/topical';

    const params = new URLSearchParams();
    if (filters.selectedUnits.length > 0) {
      params.set(
        'paper',
        filters.selectedUnits.map((u) => u.replace(/^paper/i, '')).join(',')
      );
    }
    if (filters.selectedSubtopics.length > 0) {
      filters.selectedSubtopics.forEach((s) => params.append('subtopic', s));
    }
    if (filters.questionType && filters.questionType !== 'all') {
      params.set('type', filters.questionType);
    }
    if (filters.hideObsolete === false) {
      params.set('obsolete', 'show');
    }
    if (filters.selectedTier && filters.selectedTier !== 'extended') {
      params.set('tier', filters.selectedTier);
    }
    if (filters.selectedYears.length > 0) {
      params.set('year', filters.selectedYears.join(','));
    }
    if (filters.selectedSeries.length > 0) {
      params.set('series', filters.selectedSeries.join(','));
    }
    if (filters.variant && filters.variant !== 'all') {
      params.set('variant', String(filters.variant));
    }
    if (activeSubject === 'mathematics' && filters.syllabusEra && filters.syllabusEra !== 'all') {
      params.set('era', filters.syllabusEra);
    }
    if (filters.statusFilter && filters.statusFilter !== 'all') {
      params.set('status', filters.statusFilter);
    }
    if (filters.bookmarkedOnly) {
      params.set('bookmarked', '1');
    }
    if (filters.searchQuery.trim()) {
      params.set('search', filters.searchQuery.trim());
    }
    if (selectedQuestionId) {
      params.set('q', selectedQuestionId);
    }

    const queryStr = params.toString();
    const newHash = queryStr ? `${basePath}?${queryStr}` : basePath;
    if (window.location.hash !== newHash) {
      window.history.replaceState(null, '', newHash);
    }
  }, [currentView, selectedQuestionId, filters, activeSubject]);

  const prevSubjectRef = useRef<Subject>(activeSubject);
  useEffect(() => {
    if (prevSubjectRef.current !== activeSubject) {
      prevSubjectRef.current = activeSubject;
      setActiveTab('all');
      setFilters((prev) => ({
        ...prev,
        selectedUnits: [],
        selectedSubtopics: [],
        selectedYears: [],
        selectedSeries: [],
        selectedTier: 'extended',
        variant: 'all',
        searchQuery: '',
        statusFilter: 'all',
        questionType: 'all',
        bookmarkedOnly: false,
      }));
      if (questions.length > 0) {
        setSelectedQuestionId(questions[0].id);
      } else {
        setSelectedQuestionId(null);
      }
    } else if (questions.length > 0) {
      if (!selectedQuestionId || !questions.some((q) => q.id === selectedQuestionId)) {
        setSelectedQuestionId(questions[0].id);
      }
    }
  }, [activeSubject, questions, selectedQuestionId]);

  // Save math syllabus era choice to localStorage
  useEffect(() => {
    if (filters.syllabusEra) {
      try {
        localStorage.setItem('cambridge_math_era', filters.syllabusEra);
      } catch {}
    }
  }, [filters.syllabusEra]);

  // Filter options extraction
  const availableUnits = useMemo(() => {
    const units = new Set<string>();
    questions.forEach((q) => {
      if (q.unit) units.add(q.unit);
      else if (q.paper) units.add(`paper${q.paper}`);
    });
    return Array.from(units).sort();
  }, [questions]);

  // Hierarchical taxonomy tree
  const subtopicHierarchy = useMemo(() => {
    return buildStaticSubtopicHierarchy(filters.selectedUnits, questions, activeSubject);
  }, [questions, filters.selectedUnits, activeSubject]);

  const availableYears = useMemo(() => {
    const isMathOrPhys = activeSubject === 'mathematics' || activeSubject === 'physics';
    const minYear = activeSubject === 'computer-science' ? 2023 : isMathOrPhys ? 2019 : 2021;
    const validYears = new Set<number>();
    for (let y = 2026; y >= minYear; y--) {
      validYears.add(y);
    }
    questions.forEach((q) => {
      if (q.year && q.year >= minYear && q.year <= 2026) {
        validYears.add(q.year);
      }
    });
    return Array.from(validYears).sort((a, b) => b - a);
  }, [questions, activeSubject]);

  // Filtered questions list coordinating Cambridge syllabus era, obsolete questions, tier, and components
  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      const meta = getCambridgeMetadata(q);

      // 1. 0580 Mathematics Syllabus Transition Engine
      if (activeSubject === 'mathematics') {
        const era = filters.syllabusEra || 'all';
        const qYear = q.year ?? meta.year ?? 2025;
        if (era === '2025-2028') {
          // Strictly 2025–2026 papers
          if (qYear < 2025 || qYear > 2026) return false;
        } else if (era === '2019-2024' || era === '2020-2024') {
          // Strictly 2019–2024 papers
          if (qYear < 2019 || qYear > 2024) return false;
        } else if (era === 'all') {
          // All Syllabi 2019–2026
          if (qYear < 2019 || qYear > 2026) return false;
        }
      }

      // 2. Syllabus Obsolete Filter (applies to all subjects based on official removals)
      const hideObsolete = filters.hideObsolete ?? true;
      if (hideObsolete && meta.isObsolete) {
        return false;
      }

      // 3. Cambridge Tier Filter ('all' | 'core' | 'extended' | 'practical')
      // Computer Science (0478) is untiered (all candidates sit Paper 1 & Paper 2)
      const targetTier = filters.selectedTier || filters.tier;
      if (activeSubject !== 'computer-science' && targetTier && targetTier !== 'all') {
        if (targetTier === 'extended') {
          // Extended papers: P2, P4 for 0580 Maths; P2, P4, P6 for Sciences
          const isExtendedPaper =
            meta.tier === 'extended' ||
            meta.paperNum === 2 ||
            meta.paperNum === 4 ||
            (meta.paperNum === 6 && activeSubject !== 'mathematics');
          if (!isExtendedPaper) return false;
        } else if (targetTier === 'core') {
          // Core papers: P1, P3
          const isCorePaper = meta.tier === 'core' || meta.paperNum === 1 || meta.paperNum === 3;
          if (!isCorePaper) return false;
        } else {
          if (meta.tier !== targetTier) {
            return false;
          }
        }
      }

      // 4. Paper Component Multi-Select (e.g. 'paper1', 'paper2', 'paper3', 'paper4', 'paper6')
      if (filters.selectedUnits.length > 0) {
        const qPaperKey = `paper${meta.paperNum}`;
        const matchesComponent = filters.selectedUnits.some((fu) => {
          if (fu === qPaperKey) return true;
          if (fu === meta.paperLabel) return true;
          if (fu.toLowerCase() === `paper ${meta.paperNum}`.toLowerCase()) return true;
          return false;
        });
        if (!matchesComponent) return false;
      }

      // 5. Multi-select subtopic filter: match ANY selected subtopic
      if (filters.selectedSubtopics.length > 0) {
        const matchesSubtopic =
          (q.subtopics && q.subtopics.some((s) => filters.selectedSubtopics.includes(s))) ||
          (q.subtopic && filters.selectedSubtopics.includes(q.subtopic));
        if (!matchesSubtopic) return false;
      }

      // 6. Year multi-select filter
      if (filters.selectedYears.length > 0) {
        const yrStr = String(q.year ?? meta.year ?? '');
        if (!filters.selectedYears.includes(yrStr)) {
          return false;
        }
      }

      // 7. Series / Season multi-select filter (m, s, w)
      if (filters.selectedSeries.length > 0) {
        const qSeries = String(q.series ?? meta.series ?? '').toLowerCase();
        const matchesSeries = filters.selectedSeries.some((s) => {
          const target = s.toLowerCase();
          return qSeries.startsWith(target) || target.startsWith(qSeries);
        });
        if (!matchesSeries) return false;
      }

      // 7b. Variant filter ('all' | 1 | 2 | 3)
      if (filters.variant && filters.variant !== 'all') {
        const qVariant = Number(q.variant ?? meta.variantNum ?? 0);
        if (qVariant !== Number(filters.variant)) return false;
      }

      // 8. Bookmarked filter
      if (filters.bookmarkedOnly && !bookmarks.has(q.id)) return false;

      // 9. Status filter: 'all' | 'unattempted' | 'review' | 'mastered'
      const qStatus = questionStatuses[q.id] || 'unattempted';
      if (filters.statusFilter !== 'all' && qStatus !== filters.statusFilter) return false;

      // 10. Question type filter: 'all' | 'mcq' | 'theory'
      if (filters.questionType !== 'all') {
        const qType = getQuestionType(q);
        if (qType !== filters.questionType) return false;
      }

      // 11. Search query
      if (filters.searchQuery.trim()) {
        const query = filters.searchQuery.toLowerCase();
        const matchQNum = String(q.questionNumber ?? q.question_number ?? '').toLowerCase().includes(query);
        const matchTopic = (q.topic || '').toLowerCase().includes(query);
        const matchSubtopic = (q.subtopic || '').toLowerCase().includes(query);
        const matchSubs = (q.subtopics || []).some((s) => s.toLowerCase().includes(query));
        const matchStem = (q.stemSummary || '').toLowerCase().includes(query);
        const matchSeries = (q.series || '').toLowerCase().includes(query);
        const matchPaper = meta.paperLabel.toLowerCase().includes(query);
        const matchId = q.id.toLowerCase().includes(query);
        if (!matchQNum && !matchTopic && !matchSubtopic && !matchSubs && !matchStem && !matchSeries && !matchPaper && !matchId) return false;
      }

      return true;
    }).sort(sortQuestionsLatestFirst);
  }, [questions, filters, bookmarks, questionStatuses, activeSubject]);

  // Active question item
  const activeQuestion = useMemo(() => {
    if (filteredQuestions.length === 0) return null;
    const match = filteredQuestions.find((q) => q.id === selectedQuestionId);
    return match || filteredQuestions[0];
  }, [filteredQuestions, selectedQuestionId]);

  useEffect(() => {
    if (activeQuestion && activeQuestion.id !== selectedQuestionId) {
      setSelectedQuestionId(activeQuestion.id);
    }
  }, [activeQuestion, selectedQuestionId]);

  const currentIndex = useMemo(() => {
    if (!activeQuestion) return -1;
    return filteredQuestions.findIndex((q) => q.id === activeQuestion.id);
  }, [filteredQuestions, activeQuestion]);

  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < filteredQuestions.length - 1;

  const handlePrevQuestion = useCallback(() => {
    if (hasPrev) {
      setSelectedQuestionId(filteredQuestions[currentIndex - 1].id);
    }
  }, [hasPrev, currentIndex, filteredQuestions]);

  const handleNextQuestion = useCallback(() => {
    if (hasNext) {
      setSelectedQuestionId(filteredQuestions[currentIndex + 1].id);
    }
  }, [hasNext, currentIndex, filteredQuestions]);

  // Toggle between Question Only and Showing Answers (Split view)
  const handleToggleMarkScheme = useCallback(() => {
    setViewMode((prev) => (prev === 'question-only' ? 'split' : 'question-only'));
  }, []);

  const handleCycleStatus = useCallback((id: string) => {
    cycleQuestionStatus(id);
  }, [cycleQuestionStatus]);

  const handleToggleBookmark = useCallback((id: string) => {
    toggleBookmark(id);
  }, [toggleBookmark]);

  const handleToggleActiveBookmark = useCallback(() => {
    if (!activeQuestion) return;
    toggleBookmark(activeQuestion.id);
  }, [activeQuestion, toggleBookmark]);

  // Global Keyboard shortcuts:
  // - ArrowLeft / [: Previous question
  // - ArrowRight / ]: Next question
  // - M or Space: Toggle mark scheme visibility
  // - B: Toggle Bookmark
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!currentView.endsWith('-topical')) return;
      if (isDataBookletOpen || isAuthModalOpen || isCommandPaletteOpen) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('button, a, [role="button"]'))
      ) {
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === '[' || e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        handlePrevQuestion();
      } else if (e.key === 'ArrowRight' || e.key === ']' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        handleNextQuestion();
      } else if (e.key === ' ' || e.code === 'Space') {
        if (e.repeat) return;
        e.preventDefault();
        handleToggleMarkScheme();
      } else if (e.key === 'm' || e.key === 'M') {
        if (e.repeat) return;
        e.preventDefault();
        setViewMode((prev) => (prev === 'split' ? 'question-only' : prev === 'question-only' ? 'ms-only' : 'split'));
      } else if (e.key === 'b' || e.key === 'B') {
        if (e.repeat) return;
        e.preventDefault();
        handleToggleActiveBookmark();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [currentView, isDataBookletOpen, isAuthModalOpen, isCommandPaletteOpen, handlePrevQuestion, handleNextQuestion, handleToggleMarkScheme, handleToggleActiveBookmark]);

  const isActiveInteractiveMcq = useMemo(() => {
    if (!currentView.endsWith('-topical') || activeSubject === 'mathematics' || !activeQuestion) {
      return false;
    }
    const mcqAns =
      activeQuestion.answer ||
      activeQuestion.correct_answer ||
      activeQuestion.correctAnswer ||
      activeQuestion.key;
    return getQuestionType(activeQuestion) === 'mcq' || Boolean(mcqAns);
  }, [currentView, activeSubject, activeQuestion]);

  // Global keyboard shortcut: 'D' toggles Official Formulae & Tables
  // (Shift+D works everywhere including interactive MCQs where plain 'D' picks option D)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isCommandPaletteOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key !== 'd' && e.key !== 'D') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        setIsDataBookletOpen((prev) => !prev);
        return;
      }

      if (isActiveInteractiveMcq && !isDataBookletOpen) {
        return;
      }

      e.preventDefault();
      e.stopImmediatePropagation();
      setIsDataBookletOpen((prev) => !prev);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCommandPaletteOpen, isActiveInteractiveMcq, isDataBookletOpen]);

  const handleFilterChange = (updates: Partial<FilterState>) => {
    setFilters((prev) => {
      const next = { ...prev, ...updates };
      if (updates.bookmarkedOnly !== undefined) {
        setActiveTab(updates.bookmarkedOnly ? 'bookmarked' : 'all');
      }
      return next;
    });
  };

  const handleTabChange = (tab: 'all' | 'bookmarked') => {
    setActiveTab(tab);
    setFilters((prev) => ({ ...prev, bookmarkedOnly: tab === 'bookmarked' }));
  };

  const handleResetFilters = () => {
    setActiveTab('all');
    setFilters({
      syllabusEra: 'all',
      hideObsolete: true,
      selectedTier: 'extended',
      variant: 'all',
      selectedUnits: [],
      selectedSubtopics: [],
      selectedYears: [],
      selectedSeries: [],
      searchQuery: '',
      statusFilter: 'all',
      questionType: 'all',
      bookmarkedOnly: false,
    });
  };

  const handleSelectUnitFromPalette = useCallback((subject: Subject, unitLabel: string) => {
    prevSubjectRef.current = subject;
    setActiveTab('all');
    setFilters({
      syllabusEra: 'all',
      hideObsolete: true,
      selectedTier: 'extended',
      selectedUnits: [unitLabel],
      selectedSubtopics: [],
      selectedYears: [],
      selectedSeries: [],
      searchQuery: '',
      statusFilter: 'all',
      questionType: 'all',
      bookmarkedOnly: false,
    });
    setSelectedQuestionId(null);
    const targetView: AppView = subject === 'physics'
      ? 'physics-topical'
      : subject === 'chemistry'
      ? 'chemistry-topical'
      : subject === 'biology'
      ? 'biology-topical'
      : subject === 'computer-science'
      ? 'computer-science-topical'
      : 'mathematics-topical';
    setCurrentView(targetView);
    window.location.hash = subject === 'physics'
      ? '#/physics/topical'
      : subject === 'chemistry'
      ? '#/chemistry/topical'
      : subject === 'biology'
      ? '#/biology/topical'
      : subject === 'computer-science'
      ? '#/computer-science/topical'
      : '#/mathematics/topical';
  }, []);

  const handleSelectQuestionFromPalette = useCallback((subject: Subject, questionId: string) => {
    prevSubjectRef.current = subject;
    setActiveTab('all');
    setFilters({
      syllabusEra: 'all',
      hideObsolete: false,
      selectedTier: 'all',
      selectedUnits: [],
      selectedSubtopics: [],
      selectedYears: [],
      selectedSeries: [],
      searchQuery: '',
      statusFilter: 'all',
      questionType: 'all',
      bookmarkedOnly: false,
    });
    setSelectedQuestionId(questionId);
    const targetView: AppView = subject === 'physics'
      ? 'physics-topical'
      : subject === 'chemistry'
      ? 'chemistry-topical'
      : subject === 'biology'
      ? 'biology-topical'
      : subject === 'computer-science'
      ? 'computer-science-topical'
      : 'mathematics-topical';
    setCurrentView(targetView);
    const basePath = subject === 'physics'
      ? '#/physics/topical'
      : subject === 'chemistry'
      ? '#/chemistry/topical'
      : subject === 'biology'
      ? '#/biology/topical'
      : subject === 'computer-science'
      ? '#/computer-science/topical'
      : '#/mathematics/topical';
    window.location.hash = `${basePath}?q=${encodeURIComponent(questionId)}`;
  }, []);

  const totalMarks = useMemo(() => {
    return filteredQuestions.reduce((sum, q) => sum + (q.marks ?? q.total_marks ?? 0), 0);
  }, [filteredQuestions]);

  const accentSpotlight = useMemo(() => {
    switch (activeSubject) {
      case 'mathematics':
        return 'rgba(126, 34, 206, 0.06)';
      case 'physics':
        return 'rgba(29, 78, 216, 0.06)';
      case 'chemistry':
        return 'rgba(194, 65, 12, 0.06)';
      case 'biology':
        return 'rgba(21, 128, 61, 0.06)';
      case 'computer-science':
        return 'rgba(15, 118, 110, 0.06)';
      default:
        return 'rgba(194, 65, 12, 0.06)';
    }
  }, [activeSubject]);

  const isSubjectLoading = currentView !== 'home' && (
    loadingSubject === activeSubject ||
    (activeSubject === 'mathematics' && !mathQuestions) ||
    (activeSubject === 'physics' && !physQuestions) ||
    (activeSubject === 'chemistry' && !chemQuestions) ||
    (activeSubject === 'biology' && !bioQuestions) ||
    (activeSubject === 'computer-science' && !csQuestions)
  );

  return (
    <div
      className="h-screen w-screen min-h-screen overflow-hidden bg-[var(--bg-paper)] text-[var(--ink-primary)] flex flex-col relative transition-colors"
      style={{
        '--accent-spotlight': accentSpotlight,
      } as React.CSSProperties}
    >
      <AmbientBackground />

      {/* Top Application Navbar */}
      <AppNavbar
        currentView={currentView}
        onNavigate={handleNavigate}
        cartCount={testCart.length}
        totalQuestions={questions.length}
        activeSubject={activeSubject}
        mathCount={mathQuestions?.length ?? 0}
        physCount={physQuestions?.length ?? 0}
        chemCount={chemQuestions?.length ?? 0}
        bioCount={bioQuestions?.length ?? 0}
        csCount={csQuestions?.length ?? 0}
        onOpenDataBooklet={() => setIsDataBookletOpen(true)}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
      />

      {isSubjectLoading ? (
        <div className="flex-1 flex flex-col items-center justify-center bg-transparent text-[var(--ink-muted)] gap-3 relative z-10">
          <Loader2 className="w-8 h-8 animate-spin" style={{ color: 'var(--subject-accent)' }} />
          <p className="text-sm font-medium">
            Loading Cambridge IGCSE {activeSubject === 'mathematics' ? 'Mathematics (0580)' : activeSubject === 'physics' ? 'Physics (0625)' : activeSubject === 'biology' ? 'Biology (0610)' : activeSubject === 'computer-science' ? 'Computer Science (0478)' : 'Chemistry (0620)'} questions...
          </p>
        </div>
      ) : datasetError && currentView !== 'home' && questions.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center bg-transparent text-rose-600 dark:text-rose-400 gap-3 relative z-10">
          <p className="text-sm font-medium">Error: {datasetError}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-inset)] transition-colors"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Main View Router */}
          {currentView === 'home' && (
            <React.Suspense fallback={<ViewLoadingFallback />}>
              <HomePage
                onNavigate={handleNavigate}
                questions={chemQuestions || []}
                physicsQuestions={physQuestions || []}
                mathematicsQuestions={mathQuestions || []}
                biologyQuestions={bioQuestions || []}
                csQuestions={csQuestions || []}
              />
            </React.Suspense>
          )}

          {currentView.endsWith('-test-maker') && (
            <div className={`flex-1 min-h-0 w-full overflow-hidden flex flex-col relative transition-[margin] duration-200 ${
              isDataBookletOpen ? (isDataBookletExpanded ? '2xl:mr-[960px] md:mr-[500px] lg:mr-[560px]' : 'md:mr-[500px] lg:mr-[560px]') : ''
            }`}>
              <CanvasErrorBoundary onResetFilters={handleResetFilters}>
                <React.Suspense fallback={<ViewLoadingFallback />}>
                  <TestMakerPage
                    key={activeSubject}
                    subject={activeSubject}
                    questions={questions}
                    cartQuestionIds={testCart}
                    onAddToCart={handleAddToCart}
                    onRemoveFromCart={handleRemoveFromCart}
                    onClearCart={handleClearCart}
                    onReorderCart={handleReorderCart}
                    testTitle={testTitle}
                    onSetTestTitle={setTestTitle}
                  />
                </React.Suspense>
              </CanvasErrorBoundary>
            </div>
          )}

          {currentView.endsWith('-topical') && (
            <div className={`flex-1 min-h-0 w-full overflow-visible flex flex-col relative transition-[margin] duration-200 ${
              isDataBookletOpen ? (isDataBookletExpanded ? '2xl:mr-[960px] md:mr-[500px] lg:mr-[560px]' : 'md:mr-[500px] lg:mr-[560px]') : ''
            }`}>
              {/* Top Filter & Search Bar */}
              <TopBar
                key={activeSubject}
                filters={filters}
                onFilterChange={handleFilterChange}
                availableUnits={availableUnits}
                subtopicHierarchy={subtopicHierarchy}
                availableYears={availableYears}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                totalFiltered={filteredQuestions.length}
                totalMarks={totalMarks}
                onResetFilters={handleResetFilters}
                allQuestions={questions}
              />

              {/* Main Workspace: Left Drawer + Split Canvas */}
              <div className="flex-1 min-h-0 w-full overflow-hidden flex relative">
                <QuestionList
                  questions={filteredQuestions}
                  selectedQuestionId={activeQuestion?.id || null}
                  onSelectQuestion={(q) => setSelectedQuestionId(q.id)}
                  bookmarks={bookmarks}
                  onToggleBookmark={handleToggleBookmark}
                  questionStatuses={questionStatuses}
                  onCycleStatus={handleCycleStatus}
                  activeTab={activeTab}
                  onTabChange={handleTabChange}
                  onClearFilters={handleResetFilters}
                  isDrawerOpen={isQuestionDrawerOpen}
                  onCloseDrawer={() => setIsQuestionDrawerOpen(false)}
                />

                <CanvasErrorBoundary onResetFilters={handleResetFilters}>
                  <React.Suspense fallback={<ViewLoadingFallback />}>
                    <SplitViewer
                      question={activeQuestion}
                      prevQuestion={hasPrev ? filteredQuestions[currentIndex - 1] : null}
                      nextQuestion={hasNext ? filteredQuestions[currentIndex + 1] : null}
                      allQuestions={questions}
                      questions={filteredQuestions}
                      onSelectQuestionById={(id: string) => setSelectedQuestionId(id)}
                      viewMode={viewMode}
                      onToggleMarkScheme={handleToggleMarkScheme}
                      onSetViewMode={setViewMode}
                      onPrevQuestion={handlePrevQuestion}
                      onNextQuestion={handleNextQuestion}
                      hasPrev={hasPrev}
                      hasNext={hasNext}
                      currentIndex={currentIndex}
                      totalQuestions={filteredQuestions.length}
                      questionStatus={activeQuestion ? (questionStatuses[activeQuestion.id] || 'unattempted') : 'unattempted'}
                      onCycleStatus={() => activeQuestion && handleCycleStatus(activeQuestion.id)}
                      isBookmarked={activeQuestion ? bookmarks.has(activeQuestion.id) : false}
                      onToggleBookmark={handleToggleActiveBookmark}
                      onOpenQuestionList={() => setIsQuestionDrawerOpen(true)}
                    />
                  </React.Suspense>
                </CanvasErrorBoundary>
              </div>
            </div>
          )}
        </>
      )}

      <DataBookletDrawer
        isOpen={isDataBookletOpen}
        onClose={() => setIsDataBookletOpen(false)}
        activeSubject={activeSubject}
        onExpandedChange={setIsDataBookletExpanded}
      />
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onOpen={() => setIsCommandPaletteOpen(true)}
        currentView={currentView}
        activeSubject={activeSubject}
        onNavigate={handleNavigate}
        onToggleDataBooklet={() => setIsDataBookletOpen((prev) => !prev)}
        onResetFilters={handleResetFilters}
        onToggleMarkScheme={handleToggleMarkScheme}
        onToggleBookmarkedOnly={() => handleTabChange(activeTab === 'bookmarked' ? 'all' : 'bookmarked')}
        onSelectUnitFilter={handleSelectUnitFromPalette}
        onSelectQuestion={handleSelectQuestionFromPalette}
        chemQuestions={chemQuestions}
        physQuestions={physQuestions}
        mathQuestions={mathQuestions}
        bioQuestions={bioQuestions}
        csQuestions={csQuestions}
      />
      <AuthModal isOpen={isAuthModalOpen} onClose={closeAuthModal} />
      <Analytics />
    </div>
  );
};

export default App;
