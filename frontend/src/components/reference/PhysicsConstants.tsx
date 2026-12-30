import React, { useState, useMemo } from 'react';
import { Copy, Check } from 'lucide-react';
import { MathFormula } from '../MathFormula';
import { METRIC_MULTIPLIERS } from '../../constants/referenceData';

export interface PhysicsConstantDef {
  id: string;
  name: string;
  latex: string;
  copyValue: string;
  unit: string;
  notes: string;
}

export const CAMBRIDGE_PHYSICS_CONSTANTS_DATA: PhysicsConstantDef[] = [
  {
    id: 'const-hubble',
    name: 'Hubble constant',
    latex: String.raw`H_0 \approx 2.2 \times 10^{-18}\text{ s}^{-1}`,
    copyValue: '2.2e-18',
    unit: 's⁻¹',
    notes: 'Recession velocity proportionality (v = H₀d)',
  },
  {
    id: 'const-c',
    name: 'Speed of light in a vacuum',
    latex: String.raw`c = 3.0 \times 10^8\text{ m/s}`,
    copyValue: '3.0e8',
    unit: 'm/s',
    notes: 'Electromagnetic wave speed in vacuum',
  },
  {
    id: 'const-g',
    name: 'Acceleration of free fall (gravity)',
    latex: String.raw`g = 9.8\text{ m/s}^2\text{ (or N/kg)}`,
    copyValue: '9.8',
    unit: 'm/s² (or N/kg)',
    notes: "Earth's surface (9.8 used in 2023+ syllabus)",
  },
  {
    id: 'const-sound',
    name: 'Speed of sound in air',
    latex: String.raw`v = 330\text{--}350\text{ m/s}`,
    copyValue: '340',
    unit: 'm/s',
    notes: 'At standard atmospheric temperature',
  },
];

interface PhysicsConstantsProps {
  searchQuery?: string;
}

export const PhysicsConstants: React.FC<PhysicsConstantsProps> = ({ searchQuery = '' }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => {
      setCopiedId(null);
    }, 2000);
  };

  const query = searchQuery.trim().toLowerCase();

  const filteredConstants = useMemo(() => {
    if (!query) return CAMBRIDGE_PHYSICS_CONSTANTS_DATA;
    return CAMBRIDGE_PHYSICS_CONSTANTS_DATA.filter(
      (c) =>
        c.name.toLowerCase().includes(query) ||
        c.notes.toLowerCase().includes(query) ||
        c.copyValue.toLowerCase().includes(query)
    );
  }, [query]);

  const filteredMultipliers = useMemo(() => {
    if (!query) return METRIC_MULTIPLIERS;
    return METRIC_MULTIPLIERS.filter(
      (m) =>
        m.prefix.toLowerCase().includes(query) ||
        m.symbol.toLowerCase().includes(query) ||
        m.factor.toLowerCase().includes(query) ||
        m.power.toString().includes(query)
    );
  }, [query]);

  return (
    <div className="space-y-4">
      {/* Physical Constants */}
      <div className="rounded-lg border border-[var(--border-hairline)] overflow-hidden bg-[var(--bg-surface)]">
        <div className="bg-[var(--bg-inset)] px-3.5 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[var(--ink-primary)] uppercase tracking-[0.06em]">
            Physical Constants
          </h3>
          <span className="text-[10px] font-mono tabular-nums text-[var(--ink-muted)]">
            {filteredConstants.length} {filteredConstants.length === 1 ? 'constant' : 'constants'}
          </span>
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          {filteredConstants.map((c) => {
            const isCopied = copiedId === c.id;
            return (
              <div
                key={c.id}
                className="group px-3.5 py-2.5 hover:bg-[var(--bg-inset)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="text-[13px] font-medium text-[var(--ink-primary)]">
                    {c.name}
                  </div>
                  {c.notes && (
                    <div className="text-[11px] text-[var(--ink-muted)] italic">
                      {c.notes}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                  <MathFormula
                    latex={c.latex}
                    className="text-[13px] text-[var(--ink-primary)]"
                  />

                  <button
                    type="button"
                    onClick={() => handleCopy(c.id, c.copyValue)}
                    title={`Copy value: ${c.copyValue}`}
                    aria-label={`Copy value: ${c.copyValue}`}
                    className="p-1 rounded text-[var(--ink-muted)] hover:text-[var(--ink-primary)] opacity-35 group-hover:opacity-100 transition-opacity shrink-0"
                  >
                    {isCopied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
          {filteredConstants.length === 0 && (
            <div className="p-4 text-center text-xs text-[var(--ink-muted)] italic">
              No physical constants matching &quot;{searchQuery}&quot;
            </div>
          )}
        </div>
      </div>

      {/* Metric Multipliers Table */}
      <div className="rounded-lg border border-[var(--border-hairline)] overflow-hidden bg-[var(--bg-surface)]">
        <div className="bg-[var(--bg-inset)] px-3.5 py-2 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[var(--ink-primary)] uppercase tracking-[0.06em]">
            SI Metric Prefixes
          </h3>
          <span className="text-[10px] font-mono tabular-nums text-[var(--ink-muted)]">
            {filteredMultipliers.length} prefixes
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[var(--bg-subtle)] text-[var(--ink-secondary)] font-semibold border-b border-[var(--border-hairline)]">
              <tr>
                <th className="py-2 px-3">Prefix</th>
                <th className="py-2 px-3">Symbol</th>
                <th className="py-2 px-3">Factor</th>
                <th className="py-2 px-3 text-right">Power of 10</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredMultipliers.map((m) => (
                <tr
                  key={m.prefix}
                  className="hover:bg-[var(--bg-inset)] transition-colors"
                >
                  <td className="py-2 px-3 font-medium capitalize text-[var(--ink-primary)]">
                    {m.prefix}
                  </td>
                  <td className="py-2 px-3 font-mono font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                    {m.symbol}
                  </td>
                  <td className="py-2 px-3 font-mono tabular-nums text-[var(--ink-secondary)]">
                    {m.factor}
                  </td>
                  <td className="py-2 px-3 text-right text-[var(--ink-primary)]">
                    <MathFormula latex={`10^{${m.power}}`} className="text-xs" />
                  </td>
                </tr>
              ))}
              {filteredMultipliers.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-xs text-[var(--ink-muted)] italic">
                    No prefixes matching &quot;{searchQuery}&quot;
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default PhysicsConstants;
