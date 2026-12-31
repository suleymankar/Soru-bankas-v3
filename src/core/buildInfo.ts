export interface BuildInfo {
  version: string;
  gitCommit: string;
  buildTime: string;
}

export interface FooterBuildParts {
  versionText: string;
  updateText: string;
  fullText: string;
}

export function formatIstanbulDateTime(date: Date): string {
  const parts = new Intl.DateTimeFormat('tr-TR', {
    timeZone: 'Europe/Istanbul',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}.${part('month')}.${part('year')} ${part('hour')}:${part('minute')}`;
}

export function getBuildInfo(): BuildInfo {
  const rawVersion =
    typeof __APP_VERSION__ !== 'undefined' && typeof __APP_VERSION__ === 'string'
      ? __APP_VERSION__.trim()
      : '';
  const version = rawVersion.replace(/^v/i, '') || '1.0.0';

  const rawCommit =
    typeof __GIT_COMMIT__ !== 'undefined' && typeof __GIT_COMMIT__ === 'string'
      ? __GIT_COMMIT__.trim()
      : '';

  const rawBuildTime =
    typeof __BUILD_TIME__ !== 'undefined' && typeof __BUILD_TIME__ === 'string'
      ? __BUILD_TIME__.trim()
      : '';

  return {
    version,
    gitCommit: rawCommit,
    buildTime: rawBuildTime || formatIstanbulDateTime(new Date()),
  };
}

export function formatFooterBuildParts(info: BuildInfo): FooterBuildParts {
  const normalizedVersion = info.version.trim().replace(/^v/i, '') || '1.0.0';
  const commit = info.gitCommit.trim();
  const versionText = commit
    ? `Sürüm v${normalizedVersion} (${commit})`
    : `Sürüm v${normalizedVersion}`;
  const updateText = `Son güncelleme: ${info.buildTime}`;

  return {
    versionText,
    updateText,
    fullText: `${versionText} · ${updateText}`,
  };
}
