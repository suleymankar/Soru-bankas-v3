import React from 'react';
import { formatBuildLabel, getBuildMeta } from '../core/buildInfo';

export const AppFooter: React.FC = () => {
  const { version, commit, buildTime, buildIso } = getBuildMeta();
  const versionText = formatBuildLabel(version, commit);

  return (
    <footer
      className="w-full px-4 sm:px-6 lg:px-8 pt-3 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] lg:py-4 text-xs"
      style={{
        borderTop: '1px solid var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
      aria-label="Uygulama sürüm bilgisi"
    >
      <div className="max-w-full flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-center leading-relaxed tabular-nums">
        <span className="whitespace-nowrap">{versionText}</span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">
          Son güncelleme: <time dateTime={buildIso}>{buildTime}</time>
        </span>
      </div>
    </footer>
  );
};
