import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export interface ParsedQrSvg {
  viewBox: string;
  bgPath: string;
  fgPath: string;
}

export function parseQrSvgString(svgString: string): ParsedQrSvg | null {
  const viewBoxMatch = svgString.match(/viewBox="([^"]+)"/);
  const bgMatch = svgString.match(/<path[^>]*fill="#ffffff"[^>]*d="([^"]+)"/);
  const fgMatch = svgString.match(/<path[^>]*stroke="#0f172a"[^>]*d="([^"]+)"/);
  if (!viewBoxMatch || !fgMatch) return null;
  return {
    viewBox: viewBoxMatch[1],
    bgPath: bgMatch ? bgMatch[1] : '',
    fgPath: fgMatch[1],
  };
}

export async function generateQrSvgString(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin: 4,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

interface QrCodeSvgProps {
  value: string;
  size?: number;
  className?: string;
  label?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 180,
  className = '',
  label = 'QR-Code zum Beitreten',
}) => {
  const [parsed, setParsed] = useState<ParsedQrSvg | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    generateQrSvgString(value)
      .then((svgStr) => {
        if (!active) return;
        const result = parseQrSvgString(svgStr);
        if (result) {
          setParsed(result);
        } else {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [value]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center bg-white text-slate-500 text-xs p-3 rounded-lg border border-slate-200 ${className}`}
        style={{ width: size, height: size }}
      >
        QR-Code konnte nicht erzeugt werden
      </div>
    );
  }

  if (!parsed) {
    return (
      <div
        aria-label={label}
        className={`bg-white rounded-lg ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return (
    <svg
      role="img"
      aria-label={label}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={parsed.viewBox}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={`block bg-white rounded-lg ${className}`}
    >
      {parsed.bgPath && <path fill="#ffffff" d={parsed.bgPath} />}
      <path stroke="#0f172a" d={parsed.fgPath} />
    </svg>
  );
};
