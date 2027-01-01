export interface BuildMeta {
  version: string;
  gitCommit: string;
  buildTimeIso: string;
  formattedBuildTime: string;
  versionLabel: string;
}

/**
 * ISO derleme zamanını Europe/Istanbul (UTC+3) saat diliminde
 * GG.AA.YYYY SS:DD biçimine dönüştürür.
 */
export function formatBuildTimeIstanbul(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);

    const map: Record<string, string> = {};
    for (const part of parts) {
      if (part.type !== 'literal') {
        map[part.type] = part.value;
      }
    }

    if (map.day && map.month && map.year && map.hour && map.minute) {
      return `${map.day}.${map.month}.${map.year} ${map.hour}:${map.minute}`;
    }
  } catch {
    // Intl timeZone desteklenmiyorsa sabit UTC+3 hesabına düş
  }

  const trDate = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(trDate.getUTCDate())}.${pad(trDate.getUTCMonth() + 1)}.${trDate.getUTCFullYear()} ${pad(trDate.getUTCHours())}:${pad(trDate.getUTCMinutes())}`;
}

export function formatBuildMeta(
  versionInput: string,
  gitCommitInput: string,
  buildTimeIsoInput: string,
): BuildMeta {
  const version = (versionInput || '1.0.0').trim().replace(/^v/i, '') || '1.0.0';
  const gitCommit = (gitCommitInput || '').trim();
  const buildTimeIso = (buildTimeIsoInput || '').trim();
  const formattedBuildTime = formatBuildTimeIstanbul(buildTimeIso);
  const versionLabel = gitCommit ? `Sürüm v${version} (${gitCommit})` : `Sürüm v${version}`;

  return {
    version,
    gitCommit,
    buildTimeIso,
    formattedBuildTime,
    versionLabel,
  };
}

export function getBuildMeta(): BuildMeta {
  const rawVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
  const rawCommit = typeof __GIT_COMMIT__ !== 'undefined' ? __GIT_COMMIT__ : '';
  const rawBuildTime =
    typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : new Date().toISOString();

  return formatBuildMeta(rawVersion, rawCommit, rawBuildTime);
}
