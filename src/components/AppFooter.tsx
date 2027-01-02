import React from 'react';

export function formatIstanbulBuildTime(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return '';
  }

  try {
    const formatter = new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(parsed);
    const getPart = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)?.value ?? '';

    const day = getPart('day').padStart(2, '0');
    const month = getPart('month').padStart(2, '0');
    const year = getPart('year');
    const rawHour = getPart('hour');
    const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0');
    const minute = getPart('minute').padStart(2, '0');

    if (day && month && year && hour && minute) {
      return `${day}.${month}.${year} ${hour}:${minute}`;
    }
  } catch {
    // Intl timeZone desteği yoksa UTC+3 hesabı ile devam et
  }

  const trDate = new Date(parsed.getTime() + 3 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(trDate.getUTCDate())}.${pad(trDate.getUTCMonth() + 1)}.${trDate.getUTCFullYear()} ${pad(trDate.getUTCHours())}:${pad(trDate.getUTCMinutes())}`;
}

export const AppFooter: React.FC = () => {
  const appVersion =
    typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__.trim()
      ? __APP_VERSION__.trim()
      : '1.0.0';
  const gitCommit =
    typeof __GIT_COMMIT__ !== 'undefined' && __GIT_COMMIT__.trim()
      ? __GIT_COMMIT__.trim()
      : '';
  const buildTimeIso =
    typeof __BUILD_TIME__ !== 'undefined' && __BUILD_TIME__.trim()
      ? __BUILD_TIME__.trim()
      : '';

  const formattedBuildTime = buildTimeIso ? formatIstanbulBuildTime(buildTimeIso) : '';

  return (
    <footer
      className="w-full px-4 sm:px-6 lg:px-8 pt-3 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:pb-4 text-xs text-center"
      style={{
        borderTop: '1px solid var(--border-subtle)',
        color: 'var(--text-muted)',
      }}
      aria-label="Uygulama sürüm ve güncelleme bilgisi"
    >
      <p className="m-0 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 leading-relaxed">
        <span className="font-mono-num whitespace-nowrap">
          {gitCommit ? `Sürüm v${appVersion} (${gitCommit})` : `Sürüm v${appVersion}`}
        </span>
        {formattedBuildTime && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num whitespace-nowrap">
              Son güncelleme: {formattedBuildTime}
            </span>
          </>
        )}
      </p>
    </footer>
  );
};
