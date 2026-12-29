import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  X, 
  Search, 
  Copy, 
  Check, 
  BookOpen, 
  FlaskConical, 
  Zap,
  Sigma,
  Dna,
  Cpu,
  Calculator,
  Grid,
  LayoutList
} from 'lucide-react';
import { Subject } from '../types';
import { getCanonicalSubjectTheme } from '../utils/subjectTheme';
import {
  CAMBRIDGE_MATH_FORMULAE,
  CAMBRIDGE_PHYSICS_EQUATIONS,
  CIRCUIT_SYMBOLS,
  PERIODIC_ELEMENTS,
  BIOLOGY_FOOD_TESTS,
  BIOLOGY_MAGNIFICATION_FORMULAE,
  PeriodicElement,
  EquationItem,
} from '../constants/referenceData';
import { MathFormula } from './MathFormula';
import { PhysicsConstants } from './reference/PhysicsConstants';
import { CircuitSymbols } from './reference/CircuitSymbols';
import { ChemistryReference } from './reference/ChemistryReference';
import { BiologyReference } from './reference/BiologyReference';
import { CSReference, CSReferenceTab } from './reference/CSReference';

interface DataBookletDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeSubject?: Subject;
  onExpandedChange?: (isExpanded: boolean) => void;
}

type PhysicsTab = 'equations' | 'constants' | 'symbols';
type ChemistryTab = 'periodic_table' | 'qualitative_analysis';
type BiologyTab = 'food_tests' | 'magnification';
type PeriodicTableView = 'grid' | 'cards';

function getElementCategoryStyle(category?: string) {
  switch (category) {
    case 'alkali':
      return 'bg-amber-50/70 hover:bg-amber-100/80 dark:bg-amber-950/20 dark:hover:bg-amber-950/40 border-amber-300/60 dark:border-amber-600/40 text-amber-900 dark:text-amber-200';
    case 'alkaline-earth':
      return 'bg-orange-50/70 hover:bg-orange-100/80 dark:bg-orange-950/20 dark:hover:bg-orange-950/40 border-orange-300/60 dark:border-orange-600/40 text-orange-900 dark:text-orange-200';
    case 'transition':
      return 'bg-slate-50 hover:bg-slate-100 dark:bg-dark-850 dark:hover:bg-dark-800 border-slate-200 dark:border-dark-750 text-slate-800 dark:text-slate-200';
    case 'post-transition':
      return 'bg-sky-50/70 hover:bg-sky-100/80 dark:bg-sky-950/20 dark:hover:bg-sky-950/40 border-sky-300/60 dark:border-sky-600/40 text-sky-900 dark:text-sky-200';
    case 'metalloid':
      return 'bg-teal-50/70 hover:bg-teal-100/80 dark:bg-teal-950/20 dark:hover:bg-teal-950/40 border-teal-300/60 dark:border-teal-600/40 text-teal-900 dark:text-teal-200';
    case 'nonmetal':
      return 'bg-blue-50/70 hover:bg-blue-100/80 dark:bg-blue-950/20 dark:hover:bg-blue-950/40 border-blue-300/60 dark:border-blue-600/40 text-blue-900 dark:text-blue-200';
    case 'halogen':
      return 'bg-emerald-50/70 hover:bg-emerald-100/80 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/40 border-emerald-300/60 dark:border-emerald-600/40 text-emerald-900 dark:text-emerald-200';
    case 'noble-gas':
      return 'bg-purple-50/70 hover:bg-purple-100/80 dark:bg-purple-950/20 dark:hover:bg-purple-950/40 border-purple-300/60 dark:border-purple-600/40 text-purple-900 dark:text-purple-200';
    case 'lanthanide':
      return 'bg-rose-50/70 hover:bg-rose-100/80 dark:bg-rose-950/20 dark:hover:bg-rose-950/40 border-rose-300/60 dark:border-rose-600/40 text-rose-900 dark:text-rose-200';
    case 'actinide':
      return 'bg-pink-50/70 hover:bg-pink-100/80 dark:bg-pink-950/20 dark:hover:bg-pink-950/40 border-pink-300/60 dark:border-pink-600/40 text-pink-900 dark:text-pink-200';
    default:
      return 'bg-slate-50 hover:bg-slate-100 dark:bg-dark-850 dark:hover:bg-dark-800 border-slate-200 dark:border-dark-750 text-slate-800 dark:text-slate-200';
  }
}

export const DataBookletDrawer: React.FC<DataBookletDrawerProps> = ({
  isOpen,
  onClose,
  activeSubject = 'physics',
  onExpandedChange,
}) => {
  const [subject, setSubject] = useState<Subject>(activeSubject);
  const [physicsTab, setPhysicsTab] = useState<PhysicsTab>('equations');
  const [chemistryTab, setChemistryTab] = useState<ChemistryTab>('periodic_table');
  const [biologyTab, setBiologyTab] = useState<BiologyTab>('food_tests');
  const [csTab, setCsTab] = useState<CSReferenceTab>('pseudocode');
  const [mathSection, setMathSection] = useState<'all' | 'Mensuration' | 'Algebra' | 'Trigonometry' | 'Statistics'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedElement, setSelectedElement] = useState<PeriodicElement | null>(null);
  const [periodicView, setPeriodicView] = useState<PeriodicTableView>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      return 'cards';
    }
    return 'grid';
  });

  // Biology Magnification Interactive Calculator state
  const [calcImageMm, setCalcImageMm] = useState<string>('24');
  const [calcActualUm, setCalcActualUm] = useState<string>('40');
  const [calcMag, setCalcMag] = useState<string>('');
  const [calcMode, setCalcMode] = useState<'find_m' | 'find_a' | 'find_i'>('find_m');

  const copyTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current) {
        clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  // Sync subject when drawer opens or activeSubject changes
  useEffect(() => {
    if (isOpen) {
      setSubject(activeSubject);
    }
  }, [isOpen, activeSubject]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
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
        if (selectedElement) {
          setSelectedElement(null);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, selectedElement]);

  const copyToClipboard = (text: string, id: string) => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => {
          setCopiedId(id);
          if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
          copyTimeoutRef.current = window.setTimeout(() => setCopiedId(null), 1500);
        })
        .catch(() => {});
    }
  };

  const query = searchQuery.trim().toLowerCase();

  // 1. Filtered Mathematics Formulae
  const filteredMathFormulae = useMemo(() => {
    return CAMBRIDGE_MATH_FORMULAE.filter((f) => {
      const matchSec = mathSection === 'all' || f.section === mathSection;
      if (!matchSec) return false;
      if (!query) return true;
      return (
        f.title.toLowerCase().includes(query) ||
        f.section.toLowerCase().includes(query) ||
        f.category.toLowerCase().includes(query) ||
        f.latex.toLowerCase().includes(query) ||
        (f.description && f.description.toLowerCase().includes(query))
      );
    });
  }, [mathSection, query]);

  // 2. Filtered Physics Data
  const filteredPhysicsEquations = useMemo(() => {
    if (!query) return CAMBRIDGE_PHYSICS_EQUATIONS;
    return CAMBRIDGE_PHYSICS_EQUATIONS.filter(
      (eq) =>
        eq.title.toLowerCase().includes(query) ||
        eq.formula.toLowerCase().includes(query) ||
        eq.topic.toLowerCase().includes(query) ||
        eq.latex.toLowerCase().includes(query)
    );
  }, [query]);

  // 3. Filtered Chemistry Data
  const filteredElements = useMemo(() => {
    if (!query) return PERIODIC_ELEMENTS;
    return PERIODIC_ELEMENTS.filter(
      (el) =>
        el.symbol.toLowerCase().includes(query) ||
        el.name.toLowerCase().includes(query) ||
        String(el.atomicNumber).includes(query) ||
        el.atomicMass.toLowerCase().includes(query) ||
        el.category.toLowerCase().includes(query)
    );
  }, [query]);

  // 4. Filtered Biology Data

  const filteredMagnificationFormulae = useMemo(() => {
    if (!query) return BIOLOGY_MAGNIFICATION_FORMULAE;
    return BIOLOGY_MAGNIFICATION_FORMULAE.filter(
      (f) =>
        f.title.toLowerCase().includes(query) ||
        f.latex.toLowerCase().includes(query) ||
        (f.description && f.description.toLowerCase().includes(query))
    );
  }, [query]);

  // Grid active state for periodic table drawer expansion
  const isGridActive = subject === 'chemistry' && chemistryTab === 'periodic_table' && !query && periodicView === 'grid';

  useEffect(() => {
    onExpandedChange?.(isOpen && isGridActive);
  }, [isOpen, isGridActive, onExpandedChange]);

  // Group equations by topic
  const groupedEquations = useMemo(() => {
    const groups: Record<string, EquationItem[]> = {};
    for (const eq of filteredPhysicsEquations) {
      const groupKey = eq.topic || 'General';
      if (!groups[groupKey]) groups[groupKey] = [];
      groups[groupKey].push(eq);
    }
    return groups;
  }, [filteredPhysicsEquations]);

  // Calculation for magnification tool
  const calculatedResult = useMemo(() => {
    const imgMm = parseFloat(calcImageMm);
    const actUm = parseFloat(calcActualUm);
    const magVal = parseFloat(calcMag);

    if (calcMode === 'find_m') {
      if (!isNaN(imgMm) && !isNaN(actUm) && actUm > 0) {
        // M = I (in um) / A (in um) = (imgMm * 1000) / actUm
        const m = (imgMm * 1000) / actUm;
        return {
          label: 'Magnification (M)',
          value: `× ${Math.round(m * 10) / 10}`,
          formula: `M = \\frac{I}{A} = \\frac{${imgMm}\\text{ mm} \\times 1000}{${actUm}\\text{ }\\mu\\text{m}} = \\times ${Math.round(m * 10) / 10}`,
        };
      }
    } else if (calcMode === 'find_a') {
      if (!isNaN(imgMm) && !isNaN(magVal) && magVal > 0) {
        // A (in um) = (imgMm * 1000) / magVal
        const a = (imgMm * 1000) / magVal;
        return {
          label: 'Actual Specimen Size (A)',
          value: `${Math.round(a * 100) / 100} μm`,
          formula: `A = \\frac{I}{M} = \\frac{${imgMm}\\text{ mm} \\times 1000}{${magVal}} = ${Math.round(a * 100) / 100}\\text{ }\\mu\\text{m}`,
        };
      }
    } else if (calcMode === 'find_i') {
      if (!isNaN(actUm) && !isNaN(magVal)) {
        // I (in mm) = (actUm * magVal) / 1000
        const iMm = (actUm * magVal) / 1000;
        return {
          label: 'Image Size (I)',
          value: `${Math.round(iMm * 100) / 100} mm`,
          formula: `I = M \\times A = ${magVal} \\times ${actUm}\\text{ }\\mu\\text{m} = ${(actUm * magVal).toFixed(0)}\\text{ }\\mu\\text{m} = ${Math.round(iMm * 100) / 100}\\text{ mm}`,
        };
      }
    }
    return null;
  }, [calcImageMm, calcActualUm, calcMag, calcMode]);

  if (!isOpen) return null;

  const drawerSubjectTheme = getCanonicalSubjectTheme(subject);
  const mathTheme = getCanonicalSubjectTheme('mathematics');
  const physTheme = getCanonicalSubjectTheme('physics');
  const chemTheme = getCanonicalSubjectTheme('chemistry');
  const bioTheme = getCanonicalSubjectTheme('biology');
  const csTheme = getCanonicalSubjectTheme('computer-science');
  const subjectCode = drawerSubjectTheme.code;

  return (
    <div
      className="fixed inset-0 z-[60] flex justify-end bg-transparent md:pointer-events-none select-none"
      onClick={onClose}
    >
      {/* Drawer Container */}
      <div
        className={`w-full ${
          isGridActive ? 'md:w-[92vw] lg:w-[980px] max-w-6xl' : 'sm:w-[500px] md:w-[580px]'
        } h-full bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] flex flex-col z-10 select-text transition-[width] pointer-events-auto`}
        style={{ boxShadow: 'var(--shadow-popover)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="px-4 py-3.5 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] shrink-0 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className={`w-8 h-8 rounded-md border flex items-center justify-center ${drawerSubjectTheme.badgeClass}`}>
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="font-editorial text-sm font-semibold text-[var(--ink-primary)] tracking-tight">
                    Cambridge IGCSE Reference
                  </h2>
                  <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${drawerSubjectTheme.badgeClass}`}>
                    {subjectCode}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Official 2025–2028 formulae, constants &amp; practical notes
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center kbd-keycap">
                Press D
              </span>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-inset)] transition-colors"
                title="Close Drawer (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 5-Subject Switcher */}
          <div className="flex items-center bg-[var(--bg-inset)] p-0.5 rounded-lg text-xs w-full gap-0.5 border border-[var(--border-hairline)]">
            <button
              type="button"
              onClick={() => {
                setSubject('mathematics');
                setMathSection('all');
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md font-semibold transition-colors truncate ${
                subject === 'mathematics'
                  ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Sigma className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Maths</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubject('physics');
                setPhysicsTab('equations');
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md font-semibold transition-colors truncate ${
                subject === 'physics'
                  ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Physics</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubject('chemistry');
                setChemistryTab('periodic_table');
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md font-semibold transition-colors truncate ${
                subject === 'chemistry'
                  ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Chem</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubject('biology');
                setBiologyTab('food_tests');
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md font-semibold transition-colors truncate ${
                subject === 'biology'
                  ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Dna className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Bio</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSubject('computer-science');
                setCsTab('pseudocode');
              }}
              className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-1 rounded-md font-semibold transition-colors truncate ${
                subject === 'computer-science'
                  ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">CS</span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none" />
            <input
              type="text"
              placeholder={
                subject === 'mathematics'
                  ? 'Search 0580 formulae (mensuration, algebra, sine rule)...'
                  : subject === 'physics'
                  ? 'Search 0625 equations, constants, circuit symbols...'
                  : subject === 'chemistry'
                  ? 'Search 0620 elements, anion/cation tests, flame tests...'
                  : subject === 'computer-science'
                  ? 'Search 0478 pseudocode, logic gates, SQL, flowcharts...'
                  : 'Search 0610 food tests, magnification, conversion factors...'
              }
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[var(--bg-inset)] border border-[var(--border-hairline)] rounded-lg pl-9 pr-8 py-2 text-xs text-[var(--ink-primary)] placeholder-[var(--ink-caption)] focus:outline-none focus:border-[var(--border-strong)] transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Subtopic Segmented Tabs */}
          <div>
            {subject === 'mathematics' ? (
              <div className="flex items-center bg-[var(--bg-inset)] p-0.5 rounded-lg text-xs gap-0.5 border border-[var(--border-hairline)] overflow-x-auto">
                {(['all', 'Mensuration', 'Algebra', 'Trigonometry', 'Statistics'] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setMathSection(sec)}
                    className={`flex-1 py-1 px-1.5 rounded-md font-semibold text-center transition-colors truncate text-[11px] whitespace-nowrap ${
                      mathSection === sec
                        ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    {sec === 'all' ? 'All Sections' : sec}
                  </button>
                ))}
              </div>
            ) : subject === 'physics' ? (
              <div className="grid grid-cols-3 gap-1 w-full text-xs">
                <button
                  type="button"
                  onClick={() => setPhysicsTab('equations')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    physicsTab === 'equations'
                      ? physTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Equations ({CAMBRIDGE_PHYSICS_EQUATIONS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPhysicsTab('constants')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    physicsTab === 'constants'
                      ? physTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Constants &amp; Prefixes
                </button>
                <button
                  type="button"
                  onClick={() => setPhysicsTab('symbols')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    physicsTab === 'symbols'
                      ? physTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Circuit Symbols ({CIRCUIT_SYMBOLS.length})
                </button>
              </div>
            ) : subject === 'chemistry' ? (
              <div className="grid grid-cols-2 gap-1 w-full text-xs">
                <button
                  type="button"
                  onClick={() => setChemistryTab('periodic_table')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    chemistryTab === 'periodic_table'
                      ? chemTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Periodic Table (1–118)
                </button>
                <button
                  type="button"
                  onClick={() => setChemistryTab('qualitative_analysis')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    chemistryTab === 'qualitative_analysis'
                      ? chemTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Qualitative Analysis Notes
                </button>
              </div>
            ) : subject === 'computer-science' ? (
              <div className="grid grid-cols-3 gap-1 w-full text-xs">
                <button
                  type="button"
                  onClick={() => setCsTab('pseudocode')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    csTab === 'pseudocode'
                      ? csTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Pseudocode
                </button>
                <button
                  type="button"
                  onClick={() => setCsTab('logic_gates')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    csTab === 'logic_gates'
                      ? csTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Logic Gates
                </button>
                <button
                  type="button"
                  onClick={() => setCsTab('sql_flowcharts')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    csTab === 'sql_flowcharts'
                      ? csTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  SQL &amp; Units
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-1 w-full text-xs">
                <button
                  type="button"
                  onClick={() => setBiologyTab('food_tests')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    biologyTab === 'food_tests'
                      ? bioTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Food Tests ({BIOLOGY_FOOD_TESTS.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBiologyTab('magnification')}
                  className={`py-1.5 px-1 rounded-md font-semibold text-center truncate transition-colors border ${
                    biologyTab === 'magnification'
                      ? bioTheme.badgeClass
                      : 'text-[var(--ink-muted)] hover:bg-[var(--bg-inset)] border-transparent'
                  }`}
                >
                  Magnification &amp; Calculator
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Drawer Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-[var(--bg-paper)]">
          {/* 1. MATHEMATICS (0580) */}
          {subject === 'mathematics' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] px-1">
                <span className="font-semibold">
                  Showing {filteredMathFormulae.length} of {CAMBRIDGE_MATH_FORMULAE.length} formulae
                </span>
                <span className={`text-[11px] font-mono ${mathTheme.textClass}`}>
                  Syllabus 2025–2028
                </span>
              </div>

              {filteredMathFormulae.length === 0 ? (
                <div className="text-center py-12 text-[var(--ink-muted)] text-xs">
                  No mathematical formulae matched &quot;{searchQuery}&quot;
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredMathFormulae.map((item) => {
                    const isCopied = copiedId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="p-3 flex flex-col gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border shrink-0 ${mathTheme.badgeClass}`}>
                              {item.section}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold tracking-wide bg-[var(--bg-inset)] text-[var(--ink-secondary)] border border-[var(--border-hairline)] shrink-0">
                              {item.unit}
                            </span>
                            <span className="text-xs font-semibold text-[var(--ink-primary)] leading-snug">
                              {item.title}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(item.latex, item.id)}
                            className="p-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors shrink-0"
                            title="Copy LaTeX formula"
                          >
                            {isCopied ? <Check className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                        </div>

                        <div className="w-full overflow-x-auto px-3 py-2 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-primary)] flex items-center min-h-[38px]">
                          <MathFormula latex={item.latex} className="text-xs sm:text-[13px] whitespace-nowrap" />
                        </div>

                        {item.description && (
                          <div className="text-[10.5px] text-[var(--ink-muted)] italic">
                            {item.description}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2. PHYSICS (0625) */}
          {subject === 'physics' && (
            <div className="space-y-4">
              {physicsTab === 'equations' && (
                <div className="space-y-4">
                  {Object.keys(groupedEquations).length === 0 ? (
                    <div className="text-center py-12 text-[var(--ink-muted)] text-xs">
                      No physics equations matched &quot;{searchQuery}&quot;
                    </div>
                  ) : (
                    Object.entries(groupedEquations).map(([topic, eqs]) => (
                      <div key={topic} className="space-y-2">
                        <div className="flex items-center gap-2 px-1">
                          <span className={`w-2 h-2 rounded-[2px] shrink-0 ${physTheme.swatchClass}`} />
                          <h3 className="text-xs font-bold text-[var(--ink-primary)] uppercase tracking-wider">
                            {topic}
                          </h3>
                          <span className="text-[10px] text-[var(--ink-muted)] font-mono">
                            ({eqs.length})
                          </span>
                        </div>

                        <div className="space-y-2">
                          {eqs.map((eq) => {
                            const isCopied = copiedId === eq.id;
                            return (
                              <div
                                key={eq.id}
                                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)] transition-colors"
                              >
                                <div className="sm:max-w-[45%] min-w-[130px] space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${physTheme.badgeClass}`}>
                                      {eq.unit}
                                    </span>
                                  </div>
                                  <div className="text-xs font-semibold text-[var(--ink-primary)]">
                                    {eq.title}
                                  </div>
                                  <div className="text-[11px] font-mono text-[var(--ink-muted)]">
                                    {eq.formula}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-2 flex-1 min-w-0">
                                  <div className="overflow-x-auto max-w-full px-2.5 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-primary)] flex items-center min-h-[36px]">
                                    <MathFormula latex={eq.latex} className="text-xs sm:text-sm whitespace-nowrap" />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(eq.latex, eq.id)}
                                    className="p-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)] transition-colors shrink-0"
                                    title="Copy LaTeX formula"
                                  >
                                    {isCopied ? <Check className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" /> : <Copy className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {physicsTab === 'constants' && (
                <PhysicsConstants searchQuery={searchQuery} />
              )}

              {physicsTab === 'symbols' && (
                <CircuitSymbols searchQuery={searchQuery} />
              )}
            </div>
          )}

          {/* 3. CHEMISTRY (0620) */}
          {subject === 'chemistry' && (
            <div className="space-y-4">
              {chemistryTab === 'periodic_table' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 px-1">
                    <span className="text-xs text-[var(--ink-muted)]">
                      Showing {filteredElements.length} elements
                    </span>

                    <div className="flex items-center bg-[var(--bg-inset)] border border-[var(--border-hairline)] p-0.5 rounded-lg text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setPeriodicView('grid')}
                        className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${
                          !query && periodicView === 'grid'
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <Grid className="w-3 h-3" />
                        <span>18-Col Grid</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPeriodicView('cards')}
                        className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${
                          query || periodicView === 'cards'
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <LayoutList className="w-3 h-3" />
                        <span>Cards</span>
                      </button>
                    </div>
                  </div>

                  {!query && periodicView === 'grid' ? (
                    <div className="overflow-x-auto pb-4 space-y-2.5">
                      <div className="min-w-[860px] grid gap-0.5 select-text" style={{ gridTemplateColumns: '24px repeat(18, minmax(0, 1fr))' }}>
                        <div className="h-6 flex items-center justify-center text-[9px] font-mono font-bold text-[var(--ink-caption)]">
                          P\G
                        </div>
                        {Array.from({ length: 18 }, (_, i) => (
                          <div key={`grp-${i + 1}`} className="h-6 flex items-center justify-center text-[10px] font-mono font-bold text-[var(--ink-muted)]">
                            {i + 1}
                          </div>
                        ))}

                        {[1, 2, 3, 4, 5, 6, 7].map((periodNum) => (
                          <React.Fragment key={`period-${periodNum}`}>
                            <div className="flex items-center justify-center text-[10px] font-mono font-bold text-[var(--ink-muted)] border-r border-[var(--border-hairline)]">
                              {periodNum}
                            </div>

                            {Array.from({ length: 18 }, (_, colIndex) => {
                              const groupNum = colIndex + 1;
                              if ((periodNum === 6 || periodNum === 7) && groupNum === 3) {
                                const isLanthanoid = periodNum === 6;
                                return (
                                  <div
                                    key={`fblock-ref-${periodNum}`}
                                    className={`min-h-[50px] p-1 rounded border border-dashed flex flex-col items-center justify-center text-center text-[8.5px] font-mono font-semibold ${
                                      isLanthanoid
                                        ? 'border-pink-400/50 text-pink-700 dark:text-pink-300 bg-pink-50/50 dark:bg-pink-500/10'
                                        : 'border-rose-400/50 text-rose-700 dark:text-rose-300 bg-rose-50/50 dark:bg-rose-500/10'
                                    }`}
                                    title={isLanthanoid ? 'Lanthanoids (57–71) shown below' : 'Actinoids (89–103) shown below'}
                                  >
                                    <span>{isLanthanoid ? '57–71' : '89–103'}</span>
                                    <span className="text-[7.5px] opacity-80">{isLanthanoid ? 'La–Lu' : 'Ac–Lr'}</span>
                                  </div>
                                );
                              }

                              const element = PERIODIC_ELEMENTS.find(
                                (e) => e.period === periodNum && (typeof e.group === 'number' ? e.group === groupNum : false)
                              );

                              if (!element) {
                                return <div key={`empty-${periodNum}-${colIndex}`} className="min-h-[50px] bg-transparent" />;
                              }

                              const isSelected = selectedElement?.atomicNumber === element.atomicNumber;
                              const styleClass = getElementCategoryStyle(element.category);

                              return (
                                <button
                                  key={`el-${element.atomicNumber}`}
                                  type="button"
                                  onClick={() => setSelectedElement(element)}
                                  className={`min-h-[50px] p-1 rounded border flex flex-col justify-between text-left transition-colors ${styleClass} ${
                                    isSelected ? 'ring-2 ring-[#C2410C] dark:ring-[#FB923C] z-10' : ''
                                  }`}
                                  title={`${element.name} (${element.symbol}) - Z: ${element.atomicNumber}, Ar: ${element.atomicMass}`}
                                >
                                  <div className="flex items-center justify-between w-full text-[9px] font-mono leading-none">
                                    <span className="font-bold">{element.atomicNumber}</span>
                                    <span className="text-[8px] opacity-75">{element.atomicMass}</span>
                                  </div>
                                  <div className="font-bold font-mono text-xs text-center my-0.5">
                                    {element.symbol}
                                  </div>
                                  <div className="text-[7.5px] truncate leading-none opacity-85 text-center w-full">
                                    {element.name}
                                  </div>
                                </button>
                              );
                            })}
                          </React.Fragment>
                        ))}

                        {/* f-block spacer + Lanthanoids (57–71) & Actinoids (89–103) rows */}
                        <div className="col-span-full h-2" />
                        {(
                          [
                            { label: 'La', series: 'lanthanide' as const, title: 'Lanthanoids (57–71)' },
                            { label: 'Ac', series: 'actinide' as const, title: 'Actinoids (89–103)' },
                          ] as const
                        ).map((row) => {
                          const rowElements = PERIODIC_ELEMENTS.filter((e) => e.group === row.series);
                          return (
                            <React.Fragment key={row.series}>
                              <div
                                className="flex items-center justify-center text-[9px] font-mono font-bold text-[var(--ink-muted)] border-r border-[var(--border-hairline)]"
                                title={row.title}
                              >
                                {row.label}
                              </div>
                              <div className="col-span-2 flex items-center justify-end pr-1.5 text-[9px] font-semibold text-[var(--ink-muted)]">
                                {row.title.split(' ')[0]}
                              </div>
                              {rowElements.map((element) => {
                                const isSelected = selectedElement?.atomicNumber === element.atomicNumber;
                                const styleClass = getElementCategoryStyle(element.category);
                                return (
                                  <button
                                    key={`el-${element.atomicNumber}`}
                                    type="button"
                                    onClick={() => setSelectedElement(element)}
                                    className={`min-h-[50px] p-1 rounded border flex flex-col justify-between text-left transition-colors ${styleClass} ${
                                      isSelected ? 'ring-2 ring-[#C2410C] dark:ring-[#FB923C] z-10' : ''
                                    }`}
                                    title={`${element.name} (${element.symbol}) - Z: ${element.atomicNumber}, Ar: ${element.atomicMass}`}
                                  >
                                    <div className="flex items-center justify-between w-full text-[9px] font-mono leading-none">
                                      <span className="font-bold">{element.atomicNumber}</span>
                                      <span className="text-[8px] opacity-75">{element.atomicMass}</span>
                                    </div>
                                    <div className="font-bold font-mono text-xs text-center my-0.5">
                                      {element.symbol}
                                    </div>
                                    <div className="text-[7.5px] truncate leading-none opacity-85 text-center w-full">
                                      {element.name}
                                    </div>
                                  </button>
                                );
                              })}
                              <div className="min-h-[50px] bg-transparent" />
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                      {filteredElements.map((el) => {
                        const styleClass = getElementCategoryStyle(el.category);
                        return (
                          <button
                            key={el.atomicNumber}
                            type="button"
                            onClick={() => setSelectedElement(el)}
                            className={`p-2.5 rounded-lg border text-left flex flex-col justify-between gap-1 transition-colors ${styleClass}`}
                          >
                            <div className="flex items-center justify-between w-full text-xs font-mono">
                              <span className="font-bold">Z = {el.atomicNumber}</span>
                              <span className="text-[10px] opacity-80 font-semibold">Ar: {el.atomicMass}</span>
                            </div>
                            <div className="font-mono font-extrabold text-base my-0.5 text-center">
                              {el.symbol}
                            </div>
                            <div className="text-xs font-semibold text-center truncate">
                              {el.name}
                            </div>
                            <div className="text-[9.5px] uppercase tracking-wider text-center opacity-70">
                              {el.category}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedElement && (
                    <div className={`p-4 rounded-lg border flex items-center justify-between gap-4 ${chemTheme.badgeClass}`}>
                      <div className="flex items-center gap-3">
                        <div className={`w-12 h-12 rounded-lg text-white flex flex-col items-center justify-center font-mono ${chemTheme.bgSolidClass}`}>
                          <span className="text-[10px] font-bold leading-none">{selectedElement.atomicNumber}</span>
                          <span className="text-lg font-extrabold leading-none">{selectedElement.symbol}</span>
                        </div>
                        <div>
                          <div className="text-sm font-bold text-[var(--ink-primary)] flex items-center gap-2">
                            <span>{selectedElement.name}</span>
                            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${chemTheme.badgeClass}`}>
                              Period {selectedElement.period}, Group {selectedElement.group}
                            </span>
                          </div>
                          <div className="text-xs text-[var(--ink-secondary)] font-mono mt-0.5">
                            Relative Atomic Mass: <span className="font-bold">{selectedElement.atomicMass}</span> · Category: <span className="capitalize">{selectedElement.category}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedElement(null)}
                        className="p-1 rounded-md text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {chemistryTab === 'qualitative_analysis' && (
                <ChemistryReference searchQuery={searchQuery} />
              )}
            </div>
          )}

          {/* 4. BIOLOGY (0610) */}
          {subject === 'biology' && (
            <div className="space-y-4">
              {biologyTab === 'food_tests' && (
                <BiologyReference searchQuery={searchQuery} />
              )}

              {biologyTab === 'magnification' && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-bold text-[var(--ink-primary)] uppercase tracking-wider px-1">
                      Magnification Formulae
                    </h3>
                    <div className="grid gap-2">
                      {filteredMagnificationFormulae.map((f) => (
                        <div
                          key={f.id}
                          className="p-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="text-xs font-semibold text-[var(--ink-primary)]">
                              {f.title}
                            </div>
                            {f.description && (
                              <div className="text-[10.5px] text-[var(--ink-muted)]">
                                {f.description}
                              </div>
                            )}
                          </div>
                          <div className="px-2.5 py-1.5 rounded-md bg-[var(--bg-inset)] border border-[var(--border-hairline)] shrink-0">
                            <MathFormula latex={f.latex} className="text-xs font-bold" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 rounded-lg border border-[#BBF7D0] dark:border-emerald-500/30 bg-[#F0FDF4] dark:bg-emerald-950/20 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Calculator className="w-4 h-4 text-[#15803D] dark:text-[#4ADE80]" />
                        <h4 className="text-xs font-bold text-[var(--ink-primary)]">
                          Interactive Magnification Calculator
                        </h4>
                      </div>
                      <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${bioTheme.badgeClass}`}>
                        I = M × A
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1 bg-[var(--bg-surface)] p-0.5 rounded-lg text-[11px] font-semibold border border-[var(--border-hairline)]">
                      <button
                        type="button"
                        onClick={() => setCalcMode('find_m')}
                        className={`py-1 rounded text-center transition-colors ${
                          calcMode === 'find_m'
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        Calculate M
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalcMode('find_a')}
                        className={`py-1 rounded text-center transition-colors ${
                          calcMode === 'find_a'
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        Calculate A
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalcMode('find_i')}
                        className={`py-1 rounded text-center transition-colors ${
                          calcMode === 'find_i'
                            ? 'bg-[var(--action-primary-bg)] text-[var(--action-primary-fg)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        Calculate I
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {calcMode !== 'find_i' && (
                        <div>
                          <label className="text-[10px] font-semibold text-[var(--ink-muted)] block mb-1">
                            Image Size (I) [mm]
                          </label>
                          <input
                            type="number"
                            value={calcImageMm}
                            onChange={(e) => setCalcImageMm(e.target.value)}
                            className="w-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md px-2.5 py-1.5 font-mono text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                            placeholder="e.g. 24"
                          />
                        </div>
                      )}

                      {calcMode !== 'find_a' && (
                        <div>
                          <label className="text-[10px] font-semibold text-[var(--ink-muted)] block mb-1">
                            Actual Size (A) [μm]
                          </label>
                          <input
                            type="number"
                            value={calcActualUm}
                            onChange={(e) => setCalcActualUm(e.target.value)}
                            className="w-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md px-2.5 py-1.5 font-mono text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                            placeholder="e.g. 40"
                          />
                        </div>
                      )}

                      {calcMode !== 'find_m' && (
                        <div>
                          <label className="text-[10px] font-semibold text-[var(--ink-muted)] block mb-1">
                            Magnification (M)
                          </label>
                          <input
                            type="number"
                            value={calcMag}
                            onChange={(e) => setCalcMag(e.target.value)}
                            className="w-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md px-2.5 py-1.5 font-mono text-xs text-[var(--ink-primary)] focus:outline-none focus:border-[var(--border-strong)]"
                            placeholder="e.g. 600"
                          />
                        </div>
                      )}
                    </div>

                    {calculatedResult && (
                      <div className={`p-2.5 rounded-md border flex items-center justify-between gap-2 ${bioTheme.badgeClass}`}>
                        <div>
                          <span className="text-[10px] font-bold uppercase tracking-wider block">
                            {calculatedResult.label}
                          </span>
                          <span className="text-sm font-extrabold font-mono text-[var(--ink-primary)]">
                            {calculatedResult.value}
                          </span>
                        </div>
                        <div className="text-right">
                          <MathFormula latex={calculatedResult.formula} className="text-xs" />
                        </div>
                      </div>
                    )}

                    <div className="text-[10px] text-[var(--ink-muted)] italic">
                      Tip: 1 mm = 1000 μm. Always convert Image Size from mm to μm before dividing by Actual Size in μm.
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. COMPUTER SCIENCE (0478) REFERENCE */}
          {subject === 'computer-science' && (
            <CSReference
              activeTab={csTab}
              searchQuery={searchQuery}
              copiedId={copiedId}
              onCopy={copyToClipboard}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default DataBookletDrawer;
