import { clearDriveAccessToken } from '../firebase';

export interface DriveJsonFile {
  id: string;
  name: string;
  modifiedTime: string;
  sizeBytes?: number;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive oturum süresi doldu. Lütfen yeniden bağlanın.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Lists JSON files accessible in the signed-in user's Google Drive (read-only).
 */
export async function listDriveJsonFiles(
  accessToken: string,
  searchQuery = '',
): Promise<DriveJsonFile[]> {
  const filters = [
    "(mimeType='application/json' or name contains '.json')",
    'trashed=false',
  ];
  const trimmed = searchQuery.trim();
  if (trimmed.length > 0) {
    filters.push(`name contains '${escapeDriveQueryValue(trimmed)}'`);
  }

  const params = new URLSearchParams({
    q: filters.join(' and '),
    fields: 'files(id,name,modifiedTime,size)',
    orderBy: 'modifiedTime desc',
    pageSize: '30',
    spaces: 'drive',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    clearDriveAccessToken();
    throw new DriveAuthExpiredError();
  }

  if (!res.ok) {
    throw new Error(`Google Drive dosya listesi alınamadı (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as {
    files?: { id: string; name: string; modifiedTime?: string; size?: string }[];
  };

  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime ?? new Date().toISOString(),
    sizeBytes: f.size ? Number(f.size) : undefined,
  }));
}

/**
 * Downloads the raw text content of a selected JSON file from Google Drive.
 */
export async function downloadDriveJsonFile(
  accessToken: string,
  fileId: string,
): Promise<string> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    clearDriveAccessToken();
    throw new DriveAuthExpiredError();
  }

  if (!res.ok) {
    throw new Error(`Google Drive dosyası indirilemedi (HTTP ${res.status}).`);
  }

  return res.text();
}
