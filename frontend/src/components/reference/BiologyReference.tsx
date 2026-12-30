import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { BIOLOGY_FOOD_TESTS, FoodTestItem } from '../../constants/referenceData';

interface BiologyReferenceProps {
  searchQuery?: string;
}

interface ProgressionStep {
  sublabel: string;
  dotClass: string;
}

const getProgressionSteps = (nutrient: string): ProgressionStep[] => {
  const lower = nutrient.toLowerCase();
  if (lower.includes('starch')) {
    return [
      { sublabel: 'Yellow-brown', dotClass: 'bg-amber-600 border border-amber-700/30' },
      { sublabel: 'Blue-black', dotClass: 'bg-[#0B132B] border border-slate-500/40' },
    ];
  }

  if (lower.includes('reducing sugar')) {
    return [
      { sublabel: 'Blue', dotClass: 'bg-sky-500 border border-sky-600/30' },
      { sublabel: 'Green', dotClass: 'bg-emerald-500 border border-emerald-600/30' },
      { sublabel: 'Yellow', dotClass: 'bg-amber-400 border border-amber-500/30' },
      { sublabel: 'Brick-red ppt', dotClass: 'bg-red-700 border border-red-800/30' },
    ];
  }

  if (lower.includes('protein')) {
    return [
      { sublabel: 'Light blue', dotClass: 'bg-sky-400 border border-sky-500/30' },
      { sublabel: 'Purple / violet', dotClass: 'bg-purple-600 border border-purple-700/30' },
    ];
  }

  if (lower.includes('fat') || lower.includes('lipid')) {
    return [
      { sublabel: 'Colourless', dotClass: 'bg-transparent border border-[var(--border-strong)]' },
      { sublabel: 'Milky-white emulsion', dotClass: 'bg-white border border-slate-300' },
    ];
  }

  if (lower.includes('vitamin c')) {
    return [
      { sublabel: 'Dark blue', dotClass: 'bg-blue-700 border border-blue-800/30' },
      { sublabel: 'Colourless', dotClass: 'bg-transparent border border-[var(--border-strong)]' },
    ];
  }

  return [];
};

export const BiologyReference: React.FC<BiologyReferenceProps> = ({ searchQuery = '' }) => {
  const query = searchQuery.trim().toLowerCase();

  const filteredTests = useMemo(() => {
    if (!query) return BIOLOGY_FOOD_TESTS;
    return BIOLOGY_FOOD_TESTS.filter(
      (t) =>
        t.nutrient.toLowerCase().includes(query) ||
        t.reagent.toLowerCase().includes(query) ||
        t.method.toLowerCase().includes(query) ||
        t.initialColor.toLowerCase().includes(query) ||
        t.positiveColor.toLowerCase().includes(query)
    );
  }, [query]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-[var(--ink-muted)] px-0.5">
        <span>Biochemical tests for biological molecules</span>
        <span className="font-mono tabular-nums shrink-0">{filteredTests.length} tests</span>
      </div>

      {filteredTests.length === 0 ? (
        <div className="p-8 text-center text-xs text-[var(--ink-muted)] rounded-lg border border-dashed border-[var(--border-hairline)]">
          No food tests matching &quot;{searchQuery}&quot;
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border-hairline)] overflow-hidden bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
          {filteredTests.map((t: FoodTestItem) => {
            const progression = getProgressionSteps(t.nutrient);

            return (
              <div
                key={t.nutrient}
                className="px-3.5 py-3 space-y-1.5 hover:bg-[var(--bg-inset)] transition-colors"
              >
                <div className="flex items-baseline justify-between gap-3 flex-wrap">
                  <h4 className="text-[13px] font-semibold text-[var(--ink-primary)]">
                    {t.nutrient}
                  </h4>
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {t.reagent}
                  </span>
                </div>

                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {t.method}
                </p>

                {progression.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-1 text-xs text-[var(--ink-primary)]">
                    {progression.map((step, idx) => (
                      <React.Fragment key={step.sublabel}>
                        {idx > 0 && (
                          <ArrowRight className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />
                        )}
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${step.dotClass}`} />
                          <span className={idx === progression.length - 1 ? 'font-medium' : 'text-[var(--ink-secondary)]'}>
                            {step.sublabel}
                          </span>
                        </span>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default BiologyReference;
