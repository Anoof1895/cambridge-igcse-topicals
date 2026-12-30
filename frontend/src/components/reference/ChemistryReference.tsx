import React, { useMemo, useState } from 'react';
import { MathFormula } from '../MathFormula';
import { QUALITATIVE_ANALYSIS_NOTES, QualitativeTestItem } from '../../constants/referenceData';

interface ChemistryReferenceProps {
  searchQuery?: string;
}

export type QualitativeCategory = 'all' | 'anion' | 'cation' | 'gas' | 'flame';

const formatIonLatex = (formula?: string): string => {
  if (!formula) return '';
  if (formula.startsWith('\\text')) return formula;

  const map: Record<string, string> = {
    'CO_3^{2-}': String.raw`\text{CO}_3^{2-}`,
    'Cl^-': String.raw`\text{Cl}^-`,
    'Br^-': String.raw`\text{Br}^-`,
    'I^-': String.raw`\text{I}^-`,
    'NO_3^-': String.raw`\text{NO}_3^-`,
    'SO_4^{2-}': String.raw`\text{SO}_4^{2-}`,
    'SO_3^{2-}': String.raw`\text{SO}_3^{2-}`,
    'Al^{3+}': String.raw`\text{Al}^{3+}`,
    'NH_4^+': String.raw`\text{NH}_4^+`,
    'Ca^{2+}': String.raw`\text{Ca}^{2+}`,
    'Cr^{3+}': String.raw`\text{Cr}^{3+}`,
    'Cu^{2+}': String.raw`\text{Cu}^{2+}`,
    'Fe^{2+}': String.raw`\text{Fe}^{2+}`,
    'Fe^{3+}': String.raw`\text{Fe}^{3+}`,
    'Zn^{2+}': String.raw`\text{Zn}^{2+}`,
    'NH_3': String.raw`\text{NH}_3`,
    'CO_2': String.raw`\text{CO}_2`,
    'Cl_2': String.raw`\text{Cl}_2`,
    'H_2': String.raw`\text{H}_2`,
    'O_2': String.raw`\text{O}_2`,
    'SO_2': String.raw`\text{SO}_2`,
    'Li^+': String.raw`\text{Li}^+`,
    'Na^+': String.raw`\text{Na}^+`,
    'K^+': String.raw`\text{K}^+`,
    'Ba^{2+}': String.raw`\text{Ba}^{2+}`,
  };

  return map[formula] || String.raw`\text{${formula}}`;
};

const getResultSwatch = (item: QualitativeTestItem): string | null => {
  if (item.type === 'flame') {
    switch (item.ionOrGas) {
      case 'Lithium':
        return 'bg-red-500';
      case 'Sodium':
        return 'bg-yellow-400';
      case 'Potassium':
        return 'bg-purple-500';
      case 'Calcium':
        return 'bg-orange-500';
      case 'Barium':
        return 'bg-emerald-500';
      case 'Copper(II)':
        return 'bg-teal-500';
      default:
        return null;
    }
  }
  const res = item.result.toLowerCase();
  if (res.includes('red-brown') || res.includes('reddish-brown')) return 'bg-[#8D3B1B]';
  if (res.includes('light blue')) return 'bg-sky-400';
  if (res.includes('dark blue')) return 'bg-blue-600';
  if (res.includes('green ppt') || res.includes('grey-green')) return 'bg-emerald-500';
  if (res.includes('yellow precipitate')) return 'bg-amber-400';
  if (res.includes('cream precipitate')) return 'bg-[#F5E6B8] border border-amber-400/60';
  if (res.includes('white precipitate') || res.includes('white ppt') || res.includes('cloudy white') || res.includes('milky')) {
    return 'bg-white border border-slate-300';
  }
  if (res.includes('purple to colorless')) return 'bg-purple-600';
  return null;
};

const CATEGORY_LABEL: Record<QualitativeTestItem['type'], string> = {
  anion: 'Anion',
  cation: 'Cation',
  gas: 'Gas',
  flame: 'Flame test',
};

export const ChemistryReference: React.FC<ChemistryReferenceProps> = ({ searchQuery = '' }) => {
  const [qualitativeFilter, setQualitativeFilter] = useState<QualitativeCategory>('all');

  const query = searchQuery.trim().toLowerCase();

  const filteredTests = useMemo(() => {
    return QUALITATIVE_ANALYSIS_NOTES.filter((item) => {
      const matchesCategory =
        qualitativeFilter === 'all' || item.type === qualitativeFilter;
      if (!matchesCategory) return false;

      if (!query) return true;
      return (
        item.ionOrGas.toLowerCase().includes(query) ||
        (item.formulaLatex && item.formulaLatex.toLowerCase().includes(query)) ||
        item.test.toLowerCase().includes(query) ||
        item.result.toLowerCase().includes(query) ||
        item.type.toLowerCase().includes(query)
      );
    });
  }, [qualitativeFilter, query]);

  const categories: { key: QualitativeCategory; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'anion', label: 'Anions' },
    { key: 'cation', label: 'Cations' },
    { key: 'gas', label: 'Gases' },
    { key: 'flame', label: 'Flame Tests' },
  ];

  return (
    <div className="space-y-3">
      {/* Quiet Filter Bar & Count */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 overflow-x-auto text-xs">
          {categories.map((cat) => (
            <button
              key={cat.key}
              type="button"
              onClick={() => setQualitativeFilter(cat.key)}
              className={`px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                qualitativeFilter === cat.key
                  ? 'bg-[var(--bg-subtle)] text-[var(--ink-primary)] font-semibold'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)] font-medium'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
        <span className="text-xs font-mono tabular-nums text-[var(--ink-muted)] shrink-0">
          {filteredTests.length} tests
        </span>
      </div>

      {/* Editorial Divided Table */}
      {filteredTests.length === 0 ? (
        <div className="p-8 text-center text-xs text-[var(--ink-muted)] rounded-lg border border-dashed border-[var(--border-hairline)]">
          No qualitative tests matching &quot;{searchQuery}&quot;
        </div>
      ) : (
        <div className="rounded-lg border border-[var(--border-hairline)] overflow-hidden bg-[var(--bg-surface)] divide-y divide-[var(--border-hairline)]">
          {filteredTests.map((item) => {
            const swatch = getResultSwatch(item);
            return (
              <div
                key={item.id}
                className="px-3.5 py-3 space-y-1.5 hover:bg-[var(--bg-inset)] transition-colors"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      {item.ionOrGas}
                    </span>
                    {item.formulaLatex && (
                      <MathFormula
                        latex={formatIonLatex(item.formulaLatex)}
                        className="text-xs text-[#C2410C] dark:text-[#FB923C]"
                      />
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--ink-muted)] shrink-0">
                    {CATEGORY_LABEL[item.type]}
                  </span>
                </div>

                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  <span className="font-medium text-[var(--ink-primary)]">Test:</span> {item.test}
                </p>

                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed flex items-baseline gap-1.5">
                  {swatch && (
                    <span
                      aria-hidden="true"
                      className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 translate-y-[1px] ${swatch}`}
                    />
                  )}
                  <span>
                    <span className="font-medium text-[var(--ink-primary)]">Result:</span>{' '}
                    {item.result}
                  </span>
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ChemistryReference;
