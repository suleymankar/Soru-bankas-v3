import React from 'react';
import { formatFooterBuildParts, getBuildInfo } from '../core/buildInfo';

export const AppFooter: React.FC = () => {
  const { versionText, updateText } = formatFooterBuildParts(getBuildInfo());

  return (
    <footer
      className="mt-auto px-4 sm:px-6 lg:px-8 pt-3 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:pb-4 text-xs tabular-nums"
      style={{
        borderTop: '1px solid var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
      aria-label="Uygulama sürüm ve güncelleme bilgisi"
    >
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-center leading-relaxed">
        <span className="whitespace-nowrap">{versionText}</span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">{updateText}</span>
      </div>
    </footer>
  );
};
