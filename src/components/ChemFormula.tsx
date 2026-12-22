import React from 'react';

const SUB_MAP: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
};

const SUP_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  '⁺': '+',
  '⁻': '−',
};

interface ChemFormulaProps {
  text: string;
  className?: string;
}

/**
 * Renders chemical formulas with clean typographic <sub> and <sup> elements
 * (converts Unicode sub/superscript glyphs like CH₃COO⁻ or C₅H₅NH⁺ Cl⁻).
 */
export const ChemFormula: React.FC<ChemFormulaProps> = ({ text, className }) => {
  const parts: React.ReactNode[] = [];
  let i = 0;

  while (i < text.length) {
    const ch = text[i];
    if (ch in SUB_MAP) {
      let run = '';
      while (i < text.length && text[i] in SUB_MAP) {
        run += SUB_MAP[text[i]];
        i++;
      }
      parts.push(
        <sub key={`sub-${i}`} className="text-[0.72em] leading-none align-baseline relative top-[0.22em]">
          {run}
        </sub>
      );
    } else if (ch in SUP_MAP) {
      let run = '';
      while (i < text.length && text[i] in SUP_MAP) {
        run += SUP_MAP[text[i]];
        i++;
      }
      parts.push(
        <sup key={`sup-${i}`} className="text-[0.72em] leading-none align-baseline relative -top-[0.36em]">
          {run}
        </sup>
      );
    } else {
      let run = '';
      while (i < text.length && !(text[i] in SUB_MAP) && !(text[i] in SUP_MAP)) {
        run += text[i];
        i++;
      }
      parts.push(<React.Fragment key={`txt-${i}`}>{run}</React.Fragment>);
    }
  }

  return <span className={className}>{parts}</span>;
};
