export interface BuildInfo {
  version: string;
  buildTime: string;
  gitCommit: string;
}

export function formatIstanbulDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  return `${get('day')}.${get('month')}.${get('year')} ${get('hour')}:${get('minute')}`;
}

export function getBuildInfo(): BuildInfo {
  const version =
    typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__.trim().length > 0
      ? __APP_VERSION__.trim()
      : '1.0.0';

  const buildTime =
    typeof __BUILD_TIME__ !== 'undefined' && __BUILD_TIME__.trim().length > 0
      ? __BUILD_TIME__.trim()
      : formatIstanbulDateTime(new Date());

  const gitCommit =
    typeof __GIT_COMMIT__ !== 'undefined' && __GIT_COMMIT__.trim().length > 0
      ? __GIT_COMMIT__.trim()
      : '';

  return {
    version,
    buildTime,
    gitCommit,
  };
}

export function formatFooterText(info: BuildInfo): string {
  const commitPart = info.gitCommit ? ` (${info.gitCommit})` : '';
  return `Sürüm v${info.version}${commitPart} · Son güncelleme: ${info.buildTime}`;
}
