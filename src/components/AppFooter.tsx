import React from 'react';
import { getBuildMeta } from '../core/buildInfo';

const BUILD_META = getBuildMeta();

export const AppFooter: React.FC = () => {
  return (
    <footer
      className="px-4 sm:px-6 lg:px-8 pt-3.5 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:pb-5 text-center"
      style={{
        borderTop: '1px solid var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
    >
      <p className="mx-auto max-w-full flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs leading-relaxed">
        <span className="whitespace-nowrap font-mono-num">{BUILD_META.versionLabel}</span>
        <span aria-hidden="true">·</span>
        <span className="whitespace-nowrap">
          Son güncelleme:{' '}
          <time dateTime={BUILD_META.buildTimeIso} className="font-mono-num">
            {BUILD_META.formattedBuildTime}
          </time>
        </span>
      </p>
    </footer>
  );
};
