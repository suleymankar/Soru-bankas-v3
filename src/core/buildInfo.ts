export interface BuildInfo {
  version: string;
  gitCommit: string;
  buildTime: string;
  formattedBuildTime: string;
  label: string;
}

const ISTANBUL_TIME_ZONE = 'Europe/Istanbul';

const istanbulFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: ISTANBUL_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/**
 * Verilen tarih değerini Europe/Istanbul (UTC+3) saat diliminde
 * `GG.AA.YYYY SS:DD` biçiminde döndürür.
 */
export function formatIstanbulDateTime(input: string | Date): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return typeof input === 'string' && input.trim() ? input.trim() : '--.--.---- --:--';
  }

  const parts = istanbulFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const day = map.day ?? '01';
  const month = map.month ?? '01';
  const year = map.year ?? '1970';
  const rawHour = map.hour ?? '00';
  const hour = rawHour === '24' ? '00' : rawHour;
  const minute = map.minute ?? '00';

  return `${day}.${month}.${year} ${hour}:${minute}`;
}

export function formatBuildLabel(params: {
  version: string;
  gitCommit?: string;
  formattedBuildTime: string;
}): string {
  const cleanVersion = params.version.trim() || '1.0.0';
  const cleanCommit = params.gitCommit?.trim() ?? '';
  const versionPart = cleanCommit
    ? `Sürüm v${cleanVersion} (${cleanCommit})`
    : `Sürüm v${cleanVersion}`;
  return `${versionPart} · Son güncelleme: ${params.formattedBuildTime}`;
}

export function getBuildInfo(): BuildInfo {
  const rawVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
  const version = rawVersion && rawVersion !== '0.0.0' ? rawVersion : '1.0.0';
  const gitCommit = typeof __GIT_COMMIT__ !== 'undefined' ? __GIT_COMMIT__.trim() : '';
  const buildTime =
    typeof __BUILD_TIME__ !== 'undefined' && __BUILD_TIME__
      ? __BUILD_TIME__
      : new Date().toISOString();
  const formattedBuildTime = formatIstanbulDateTime(buildTime);
  const label = formatBuildLabel({ version, gitCommit, formattedBuildTime });

  return {
    version,
    gitCommit,
    buildTime,
    formattedBuildTime,
    label,
  };
}
