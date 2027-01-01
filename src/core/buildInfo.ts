export interface BuildInfo {
  version: string;
  commit: string;
  buildTime: string;
}

export function getBuildInfo(): BuildInfo {
  const version =
    typeof __APP_VERSION__ === 'string' && __APP_VERSION__.trim().length > 0
      ? __APP_VERSION__.trim()
      : '1.0.0';
  const commit =
    typeof __GIT_COMMIT__ === 'string' && __GIT_COMMIT__.trim().length > 0
      ? __GIT_COMMIT__.trim()
      : '';
  const buildTime =
    typeof __BUILD_TIME__ === 'string' && __BUILD_TIME__.trim().length > 0
      ? __BUILD_TIME__.trim()
      : '—';

  return { version, commit, buildTime };
}

export function formatVersionPart(info: Pick<BuildInfo, 'version' | 'commit'>): string {
  return info.commit ? `Sürüm v${info.version} (${info.commit})` : `Sürüm v${info.version}`;
}

export function formatFooterBuildLabel(info: BuildInfo): string {
  return `${formatVersionPart(info)} · Son güncelleme: ${info.buildTime}`;
}
