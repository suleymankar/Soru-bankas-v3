import React, { useMemo } from 'react';
import { ShieldAlert } from 'lucide-react';
import { auditSvgMarkup } from '../core/xlsxImporter';

interface SvgChartRendererProps {
  svg: string;
  caption?: string;
}

export const SvgChartRenderer: React.FC<SvgChartRendererProps> = ({ svg, caption }) => {
  const audit = useMemo(() => auditSvgMarkup(svg), [svg]);

  if (!svg.trim()) return null;

  if (!audit.valid) {
    return (
      <div
        className="rounded-lg p-4 flex items-center gap-3 text-xs"
        style={{
          backgroundColor: 'var(--status-error-bg)',
          border: '1px solid var(--status-error-border)',
          color: 'var(--status-error-text)',
        }}
      >
        <ShieldAlert className="w-4 h-4 shrink-0" />
        <span>Güvenlik denetiminden geçemeyen SVG grafik engellendi: {audit.errors[0]}</span>
      </div>
    );
  }

  return (
    <figure
      className="rounded-lg p-3 sm:p-4"
      style={{
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--border-subtle)',
      }}
    >
      <div
        className="ap-svg-canvas max-w-[460px] mx-auto"
        dangerouslySetInnerHTML={{ __html: audit.sanitizedThemeSvg ?? svg }}
      />
      {caption && (
        <figcaption
          className="text-xs text-center mt-2"
          style={{ color: 'var(--text-secondary)' }}
        >
          {caption}
        </figcaption>
      )}
    </figure>
  );
};
