import React from 'react';
import { getBuildInfo } from '../core/buildInfo';

export const AppFooter: React.FC = () => {
  const { version, gitCommit, formattedBuildTime } = getBuildInfo();

  return (
    <footer
      className="w-full px-4 sm:px-6 lg:px-8 pt-3 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-4 text-center text-xs leading-relaxed"
      style={{
        borderTop: '1px solid var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
      aria-label="Uygulama sürüm bilgisi"
    >
      <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 tabular-nums">
        <span className="whitespace-nowrap">
          Sürüm v{version}
          {gitCommit ? ` (${gitCommit})` : ''}
        </span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">Son güncelleme: {formattedBuildTime}</span>
      </p>
    </footer>
  );
};
