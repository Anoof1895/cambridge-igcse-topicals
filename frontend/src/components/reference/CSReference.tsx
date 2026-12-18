import React, { useMemo } from 'react';
import { Copy, Check } from 'lucide-react';

export type CSReferenceTab = 'pseudocode' | 'logic_gates' | 'sql_flowcharts';

interface CSReferenceProps {
  activeTab: CSReferenceTab;
  searchQuery?: string;
  copiedId?: string | null;
  onCopy?: (text: string, id: string) => void;
}

interface PseudocodeItem {
  id: string;
  category: string;
  title: string;
  syntax: string;
  notes: string;
}

const PSEUDOCODE_REFERENCE: PseudocodeItem[] = [
  {
    id: 'ps_types',
    category: 'Data Types & Declarations',
    title: 'Variables, Constants & Basic Types',
    syntax: `DECLARE Count : INTEGER
DECLARE Price : REAL
DECLARE Grade : CHAR
DECLARE Name : STRING
DECLARE Valid : BOOLEAN
CONSTANT Pi ← 3.142`,
    notes: 'Identifier names use PascalCase. Assignment uses ←. Basic types: INTEGER, REAL, CHAR, STRING, BOOLEAN.',
  },
  {
    id: 'ps_arrays',
    category: 'Data Types & Declarations',
    title: '1D & 2D Arrays',
    syntax: `DECLARE Names : ARRAY[1:30] OF STRING
DECLARE Grid : ARRAY[1:10, 1:5] OF INTEGER
Names[1] ← "Ada"
Grid[Row, Col] ← 0`,
    notes: 'Cambridge 0478 arrays use explicit lower:upper bounds (commonly 1-based).',
  },
  {
    id: 'ps_io',
    category: 'Input / Output & Operators',
    title: 'INPUT, OUTPUT & Operators',
    syntax: `OUTPUT "Enter score: "
INPUT Score
// Relational: =, <, <=, >, >=, <>
// Logical: AND, OR, NOT
// Arithmetic: +, -, *, /, ^, DIV, MOD`,
    notes: 'DIV returns integer quotient (e.g. 10 DIV 3 = 3); MOD returns remainder (10 MOD 3 = 1).',
  },
  {
    id: 'ps_selection',
    category: 'Control Flow',
    title: 'IF ... THEN ... ELSE & CASE OF',
    syntax: `IF Mark >= 50
  THEN
    OUTPUT "Pass"
  ELSE
    OUTPUT "Fail"
ENDIF

CASE OF Grade
  'A' : OUTPUT "Distinction"
  'B' : OUTPUT "Merit"
  OTHERWISE : OUTPUT "Check"
ENDCASE`,
    notes: 'Always terminate blocks with ENDIF or ENDCASE.',
  },
  {
    id: 'ps_loops',
    category: 'Control Flow',
    title: 'FOR, REPEAT ... UNTIL & WHILE Loops',
    syntax: `FOR Counter ← 1 TO 10 STEP 1
  Total ← Total + Counter
NEXT Counter

REPEAT
  INPUT Password
UNTIL Password = "Secret"

WHILE Number <> -1 DO
  INPUT Number
ENDWHILE`,
    notes: 'FOR = count-controlled; REPEAT..UNTIL = post-condition (runs ≥ 1 time); WHILE..DO..ENDWHILE = pre-condition (runs ≥ 0 times).',
  },
  {
    id: 'ps_subroutines',
    category: 'Subroutines',
    title: 'Procedures & Functions',
    syntax: `PROCEDURE PrintLine(Count : INTEGER)
  FOR i ← 1 TO Count
    OUTPUT "-"
  NEXT i
ENDPROCEDURE
CALL PrintLine(10)

FUNCTION Square(N : INTEGER) RETURNS INTEGER
  RETURN N * N
ENDFUNCTION
Ans ← Square(5)`,
    notes: 'Procedures are invoked with CALL and return no value; Functions declare RETURNS <type> and return a value with RETURN.',
  },
  {
    id: 'ps_library',
    category: 'Library & String Routines',
    title: 'String & Math Library Routines',
    syntax: `LENGTH("Hello")           // 5
SUBSTRING("Computer", 1, 4) // "Comp" (1-indexed start, length)
UCASE("abc")              // "ABC"
LCASE("XYZ")              // "xyz"
ROUND(3.14159, 2)         // 3.14
RANDOM()                  // Real in [0, 1)`,
    notes: 'SUBSTRING(str, start, length) starts at character position 1 in Cambridge 0478 pseudocode.',
  },
  {
    id: 'ps_files',
    category: 'File Handling',
    title: 'Sequential Text File Handling',
    syntax: `OPENFILE "Data.txt" FOR READ
READFILE "Data.txt", LineText
CLOSEFILE "Data.txt"

OPENFILE "Out.txt" FOR WRITE
WRITEFILE "Out.txt", "Saved line"
CLOSEFILE "Out.txt"`,
    notes: 'Modes in 0478: READ and WRITE. Always close files with CLOSEFILE.',
  },
];

interface LogicGateSpec {
  name: string;
  notation: string;
  description: string;
  headers: string[];
  rows: string[][];
  svg: React.ReactNode;
}

const LOGIC_GATES: LogicGateSpec[] = [
  {
    name: 'NOT Gate',
    notation: 'X = NOT A',
    description: 'Inverts the single input (output is 1 when A is 0).',
    headers: ['A', 'X'],
    rows: [
      ['0', '1'],
      ['1', '0'],
    ],
    svg: (
      <svg viewBox="0 0 110 50" className="w-24 h-11 stroke-current fill-none" strokeWidth="2.2">
        <line x1="6" y1="25" x2="32" y2="25" />
        <polygon points="32,10 32,40 68,25" />
        <circle cx="73" cy="25" r="4.5" />
        <line x1="78" y1="25" x2="104" y2="25" />
      </svg>
    ),
  },
  {
    name: 'AND Gate',
    notation: 'X = A AND B',
    description: 'Output is 1 only when BOTH A and B are 1.',
    headers: ['A', 'B', 'X'],
    rows: [
      ['0', '0', '0'],
      ['0', '1', '0'],
      ['1', '0', '0'],
      ['1', '1', '1'],
    ],
    svg: (
      <svg viewBox="0 0 110 50" className="w-24 h-11 stroke-current fill-none" strokeWidth="2.2">
        <line x1="6" y1="16" x2="30" y2="16" />
        <line x1="6" y1="34" x2="30" y2="34" />
        <path d="M 30 9 L 54 9 A 16 16 0 0 1 54 41 L 30 41 Z" />
        <line x1="70" y1="25" x2="104" y2="25" />
      </svg>
    ),
  },
  {
    name: 'OR Gate',
    notation: 'X = A OR B',
    description: 'Output is 1 when A is 1 OR B is 1 (or both).',
    headers: ['A', 'B', 'X'],
    rows: [
      ['0', '0', '0'],
      ['0', '1', '1'],
      ['1', '0', '1'],
      ['1', '1', '1'],
    ],
    svg: (
      <svg viewBox="0 0 110 50" className="w-24 h-11 stroke-current fill-none" strokeWidth="2.2">
        <line x1="6" y1="16" x2="33" y2="16" />
        <line x1="6" y1="34" x2="33" y2="34" />
        <path d="M 28 9 Q 40 25 28 41 L 46 41 Q 64 41 74 25 Q 64 9 46 9 Z" />
        <line x1="74" y1="25" x2="104" y2="25" />
      </svg>
    ),
  },
  {
    name: 'NAND Gate',
    notation: 'X = A NAND B',
    description: 'Inverted AND: output is 0 only when both A and B are 1.',
    headers: ['A', 'B', 'X'],
    rows: [
      ['0', '0', '1'],
      ['0', '1', '1'],
      ['1', '0', '1'],
      ['1', '1', '0'],
    ],
    svg: (
      <svg viewBox="0 0 110 50" className="w-24 h-11 stroke-current fill-none" strokeWidth="2.2">
        <line x1="6" y1="16" x2="28" y2="16" />
        <line x1="6" y1="34" x2="28" y2="34" />
        <path d="M 28 9 L 50 9 A 16 16 0 0 1 50 41 L 28 41 Z" />
        <circle cx="71" cy="25" r="4.5" />
        <line x1="76" y1="25" x2="104" y2="25" />
      </svg>
    ),
  },
  {
    name: 'NOR Gate',
    notation: 'X = A NOR B',
    description: 'Inverted OR: output is 1 only when both A and B are 0.',
    headers: ['A', 'B', 'X'],
    rows: [
      ['0', '0', '1'],
      ['0', '1', '0'],
      ['1', '0', '0'],
      ['1', '1', '0'],
    ],
    svg: (
      <svg viewBox="0 0 110 50" className="w-24 h-11 stroke-current fill-none" strokeWidth="2.2">
        <line x1="6" y1="16" x2="31" y2="16" />
        <line x1="6" y1="34" x2="31" y2="34" />
        <path d="M 26 9 Q 38 25 26 41 L 44 41 Q 60 41 70 25 Q 60 9 44 9 Z" />
        <circle cx="75" cy="25" r="4.5" />
        <line x1="80" y1="25" x2="104" y2="25" />
      </svg>
    ),
  },
  {
    name: 'XOR Gate',
    notation: 'X = A XOR B',
    description: 'Exclusive OR: output is 1 when A and B are DIFFERENT.',
    headers: ['A', 'B', 'X'],
    rows: [
      ['0', '0', '0'],
      ['0', '1', '1'],
      ['1', '0', '1'],
      ['1', '1', '0'],
    ],
    svg: (
      <svg viewBox="0 0 110 50" className="w-24 h-11 stroke-current fill-none" strokeWidth="2.2">
        <line x1="6" y1="16" x2="29" y2="16" />
        <line x1="6" y1="34" x2="29" y2="34" />
        <path d="M 23 9 Q 35 25 23 41" />
        <path d="M 30 9 Q 42 25 30 41 L 48 41 Q 66 41 76 25 Q 66 9 48 9 Z" />
        <line x1="76" y1="25" x2="104" y2="25" />
      </svg>
    ),
  },
];

const FLOWCHART_SYMBOLS = [
  {
    name: 'Terminator (Start / Stop)',
    use: 'Marks the beginning or end of an algorithm.',
    svg: (
      <svg viewBox="0 0 90 36" className="w-20 h-9 stroke-current fill-none" strokeWidth="2">
        <rect x="8" y="6" width="74" height="24" rx="12" />
      </svg>
    ),
  },
  {
    name: 'Process',
    use: 'Assignment, calculation, or general instruction.',
    svg: (
      <svg viewBox="0 0 90 36" className="w-20 h-9 stroke-current fill-none" strokeWidth="2">
        <rect x="8" y="6" width="74" height="24" />
      </svg>
    ),
  },
  {
    name: 'Input / Output',
    use: 'Data entered by user or displayed/printed out.',
    svg: (
      <svg viewBox="0 0 90 36" className="w-20 h-9 stroke-current fill-none" strokeWidth="2">
        <polygon points="18,6 84,6 72,30 6,30" />
      </svg>
    ),
  },
  {
    name: 'Decision',
    use: 'Boolean condition branching Yes / No (True / False).',
    svg: (
      <svg viewBox="0 0 90 40" className="w-20 h-10 stroke-current fill-none" strokeWidth="2">
        <polygon points="45,4 82,20 45,36 8,20" />
      </svg>
    ),
  },
  {
    name: 'Subroutine',
    use: 'Calls a predefined procedure or function.',
    svg: (
      <svg viewBox="0 0 90 36" className="w-20 h-9 stroke-current fill-none" strokeWidth="2">
        <rect x="8" y="6" width="74" height="24" />
        <line x1="18" y1="6" x2="18" y2="30" />
        <line x1="72" y1="6" x2="72" y2="30" />
      </svg>
    ),
  },
];

const BINARY_UNITS = [
  { unit: 'Bit (b)', value: '0 or 1', bytes: '1/8 byte' },
  { unit: 'Nibble', value: '4 bits', bytes: '1/2 byte' },
  { unit: 'Byte (B)', value: '8 bits', bytes: '1 B' },
  { unit: 'Kibibyte (KiB)', value: '1024 B', bytes: '2¹⁰ B' },
  { unit: 'Mebibyte (MiB)', value: '1024 KiB', bytes: '2²⁰ B' },
  { unit: 'Gibibyte (GiB)', value: '1024 MiB', bytes: '2³⁰ B' },
  { unit: 'Tebibyte (TiB)', value: '1024 GiB', bytes: '2⁴⁰ B' },
  { unit: 'Pebibyte (PiB)', value: '1024 TiB', bytes: '2⁵⁰ B' },
  { unit: 'Exbibyte (EiB)', value: '1024 PiB', bytes: '2⁶⁰ B' },
];

export const CSReference: React.FC<CSReferenceProps> = ({
  activeTab,
  searchQuery = '',
  copiedId = null,
  onCopy,
}) => {
  const q = searchQuery.trim().toLowerCase();

  const filteredPseudocode = useMemo(() => {
    if (!q) return PSEUDOCODE_REFERENCE;
    return PSEUDOCODE_REFERENCE.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.syntax.toLowerCase().includes(q) ||
        item.notes.toLowerCase().includes(q)
    );
  }, [q]);

  const filteredGates = useMemo(() => {
    if (!q) return LOGIC_GATES;
    return LOGIC_GATES.filter(
      (g) =>
        g.name.toLowerCase().includes(q) ||
        g.notation.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q)
    );
  }, [q]);

  if (activeTab === 'pseudocode') {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Official Cambridge IGCSE 0478 (2023–2028) Paper 2 Pseudocode syntax specification.
          </p>
          <span className="text-[11px] text-slate-400 shrink-0">
            {filteredPseudocode.length} sections
          </span>
        </div>

        <div className="space-y-3">
          {filteredPseudocode.map((item) => (
            <div
              key={item.id}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] hover:border-teal-500/40 transition-all space-y-2 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                    {item.category}
                  </span>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    {item.title}
                  </h4>
                </div>
                {onCopy && (
                  <button
                    type="button"
                    onClick={() => onCopy(item.syntax, item.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-teal-600 dark:hover:text-teal-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                    title="Copy pseudocode snippet"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-[11px] leading-relaxed font-mono text-slate-800 dark:text-teal-100 overflow-x-auto">
                <code>{item.syntax}</code>
              </pre>

              <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.notes}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (activeTab === 'logic_gates') {
    return (
      <div className="space-y-3">
        <p className="text-xs text-slate-500 dark:text-slate-400 px-1">
          Standard Cambridge 0478 Topic 10 logic gate symbols, expressions, and truth tables.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredGates.map((gate) => (
            <div
              key={gate.name}
              className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] space-y-2.5 shadow-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">{gate.name}</h4>
                  <code className="text-[11px] font-mono font-semibold text-teal-700 dark:text-teal-300">
                    {gate.notation}
                  </code>
                </div>
                <div className="text-slate-800 dark:text-teal-200 shrink-0">{gate.svg}</div>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-400">{gate.description}</p>

              <table className="w-full text-center text-[11px] font-mono border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200">
                    {gate.headers.map((h) => (
                      <th key={h} className="py-1 px-2 border border-slate-200 dark:border-slate-700 font-bold">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {gate.rows.map((row, idx) => (
                    <tr key={idx} className="text-slate-700 dark:text-slate-300">
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`py-0.5 px-2 border border-slate-200 dark:border-slate-700 ${
                            ci === row.length - 1 && cell === '1'
                              ? 'font-bold text-teal-700 dark:text-teal-300 bg-teal-50/70 dark:bg-teal-950/30'
                              : ''
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // sql_flowcharts tab
  return (
    <div className="space-y-4">
      {/* SQL Quick Reference */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] space-y-2 shadow-xs">
        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
          SQL Single-Table Query Syntax (Topic 9)
        </h4>
        <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-[11px] leading-relaxed font-mono text-slate-800 dark:text-teal-100 overflow-x-auto">
          <code>{`SELECT Field1, Field2
FROM TableName
WHERE Price > 10 AND InStock = TRUE
ORDER BY Field1 ASC;  -- or DESC

SELECT COUNT(ID), SUM(Marks)
FROM Students
WHERE Grade = 'A' OR Grade = 'B';`}</code>
        </pre>
        <p className="text-[11px] text-slate-600 dark:text-slate-400">
          2023–2028 syllabus clauses: <code className="font-mono">SELECT</code>,{' '}
          <code className="font-mono">FROM</code>, <code className="font-mono">WHERE</code>,{' '}
          <code className="font-mono">ORDER BY ASC/DESC</code>, <code className="font-mono">SUM</code>,{' '}
          <code className="font-mono">COUNT</code>, <code className="font-mono">AND</code>,{' '}
          <code className="font-mono">OR</code>.
        </p>
      </div>

      {/* Flowchart Symbols */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] space-y-2.5 shadow-xs">
        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
          Standard Flowchart Symbols (Topic 7)
        </h4>
        <div className="space-y-2">
          {FLOWCHART_SYMBOLS.map((sym) => (
            <div
              key={sym.name}
              className="flex items-center gap-3 p-2 rounded-lg bg-slate-50/80 dark:bg-slate-900/40 border border-slate-200/60 dark:border-slate-800"
            >
              <div className="text-teal-700 dark:text-teal-300 shrink-0">{sym.svg}</div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">{sym.name}</div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">{sym.use}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Binary Data Storage Prefixes */}
      <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/[0.07] bg-white dark:bg-white/[0.02] space-y-2 shadow-xs">
        <h4 className="text-xs font-bold text-slate-900 dark:text-white">
          IEC Binary Prefixes (Topic 1.3 — Uses 1024, NOT 1000)
        </h4>
        <table className="w-full text-left text-[11px] font-mono border-collapse">
          <thead>
            <tr className="bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200">
              <th className="py-1 px-2 border border-slate-200 dark:border-slate-700">Unit</th>
              <th className="py-1 px-2 border border-slate-200 dark:border-slate-700">Equivalent</th>
              <th className="py-1 px-2 border border-slate-200 dark:border-slate-700">Power of 2</th>
            </tr>
          </thead>
          <tbody>
            {BINARY_UNITS.map((u) => (
              <tr key={u.unit} className="text-slate-700 dark:text-slate-300">
                <td className="py-1 px-2 border border-slate-200 dark:border-slate-700 font-semibold">{u.unit}</td>
                <td className="py-1 px-2 border border-slate-200 dark:border-slate-700">{u.value}</td>
                <td className="py-1 px-2 border border-slate-200 dark:border-slate-700 text-teal-700 dark:text-teal-300">{u.bytes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
