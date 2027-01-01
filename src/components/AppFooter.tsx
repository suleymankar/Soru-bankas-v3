import React from 'react';
import { formatVersionPart, getBuildInfo } from '../core/buildInfo';

export const AppFooter: React.FC = () => {
  const info = getBuildInfo();
  const versionText = formatVersionPart(info);

  return (
    <footer
      className="px-4 sm:px-6 lg:px-8 pt-3 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:py-3 text-xs text-center"
      style={{
        borderTop: '1px solid var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
      aria-label="Uygulama sürüm ve güncelleme bilgisi"
    >
      <p className="m-0 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 leading-relaxed tabular-nums">
        <span className="whitespace-nowrap">{versionText}</span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">Son güncelleme: {info.buildTime}</span>
      </p>
    </footer>
  );
};
