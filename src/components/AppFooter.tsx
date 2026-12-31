import React from 'react';
import { getBuildInfo } from '../core/buildInfo';

export const AppFooter: React.FC = () => {
  const { version, buildTime, gitCommit } = getBuildInfo();

  return (
    <footer
      className="mt-8 pt-4 border-t text-center text-xs leading-relaxed"
      style={{
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
      aria-label="Uygulama sürüm ve güncelleme bilgisi"
    >
      <p className="m-0 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 tabular-nums">
        <span className="whitespace-nowrap">
          Sürüm v{version}
          {gitCommit ? ` (${gitCommit})` : ''}
        </span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">Son güncelleme: {buildTime}</span>
      </p>
    </footer>
  );
};
