import React, { useMemo } from 'react';
import { generateQrMatrix } from '../utils/qrCode';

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
  const qr = useMemo(() => {
    try {
      return generateQrMatrix(value);
    } catch {
      return null;
    }
  }, [value]);

  if (!qr) {
    return (
      <div
        className={`flex items-center justify-center bg-white text-slate-500 text-xs p-3 rounded-lg border border-slate-200 ${className}`}
        style={{ width: size, height: size }}
      >
        URL zu lang für QR
      </div>
    );
  }

  const quiet = 3;
  const viewSize = qr.size + quiet * 2;
  const pathParts: string[] = [];
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) {
      if (qr.modules[r][c]) {
        pathParts.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={`block bg-white rounded-lg ${className}`}
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      <path d={pathParts.join('')} fill="#0f172a" />
    </svg>
  );
};
