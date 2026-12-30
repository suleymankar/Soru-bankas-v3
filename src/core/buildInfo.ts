export interface BuildMeta {
  version: string;
  commit: string;
  buildTime: string;
  buildIso: string;
}

export function formatIstanbulDateTime(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Istanbul',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return `${map.day}.${map.month}.${map.year} ${map.hour}:${map.minute}`;
  } catch {
    const trMs = date.getTime() + 3 * 60 * 60 * 1000;
    const d = new Date(trMs);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  }
}

export function formatBuildLabel(version: string, commit?: string): string {
  const cleanVersion = version.replace(/^v/i, '').trim() || '1.0.0';
  const cleanCommit = (commit ?? '').trim();
  return cleanCommit ? `Sürüm v${cleanVersion} (${cleanCommit})` : `Sürüm v${cleanVersion}`;
}

export function getBuildMeta(): BuildMeta {
  const rawVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__.trim() : '';
  const version = rawVersion.replace(/^v/i, '') || '1.0.0';
  const commit = typeof __GIT_COMMIT__ === 'string' ? __GIT_COMMIT__.trim() : '';
  const rawBuildTime = typeof __BUILD_TIME__ === 'string' ? __BUILD_TIME__.trim() : '';
  const rawBuildIso = typeof __BUILD_ISO__ === 'string' ? __BUILD_ISO__.trim() : '';
  const fallbackNow = new Date();

  return {
    version,
    commit,
    buildTime: rawBuildTime || formatIstanbulDateTime(fallbackNow),
    buildIso: rawBuildIso || fallbackNow.toISOString(),
  };
}
