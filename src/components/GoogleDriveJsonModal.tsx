import React, { useCallback, useEffect, useState } from 'react';
import { FileJson, HardDrive, Loader2, RefreshCw, Search } from 'lucide-react';
import {
  DriveAuthExpiredError,
  downloadDriveJsonFile,
  listDriveJsonFiles,
  type DriveJsonFile,
} from '../adapters/googleDrive';
import { getDriveAccessToken, requestDriveAccessToken } from '../firebase';
import { Modal } from './Modal';

interface GoogleDriveJsonModalProps {
  open: boolean;
  onClose: () => void;
  onSelectFile: (fileName: string, jsonText: string) => void;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || Number.isNaN(bytes)) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const GoogleDriveJsonModal: React.FC<GoogleDriveJsonModalProps> = ({
  open,
  onClose,
  onSelectFile,
}) => {
  const [files, setFiles] = useState<DriveJsonFile[]>([]);
  const [search, setSearch] = useState('');
  const [needsDriveAuth, setNeedsDriveAuth] = useState(false);
  const [loading, setLoading] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchFiles = useCallback(async (token: string, queryText = '') => {
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await listDriveJsonFiles(token, queryText);
      setFiles(list);
      setNeedsDriveAuth(false);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setNeedsDriveAuth(true);
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          err instanceof Error ? err.message : 'Google Drive dosyaları alınırken hata oluştu.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const token = getDriveAccessToken();
    if (!token) {
      setNeedsDriveAuth(true);
      setFiles([]);
      setErrorMsg('');
    } else {
      void fetchFiles(token, search);
    }
  }, [open, fetchFiles]);

  const handleConnectDrive = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const token = await requestDriveAccessToken(true);
      await fetchFiles(token, search);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        setErrorMsg(
          msg || 'Google Drive bağlantısı kurulamadı. Açılır pencereye izin verip tekrar deneyin.',
        );
      }
      setLoading(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const token = getDriveAccessToken();
    if (!token) {
      setNeedsDriveAuth(true);
      return;
    }
    void fetchFiles(token, search);
  };

  const handlePickFile = async (file: DriveJsonFile) => {
    const token = getDriveAccessToken();
    if (!token) {
      setNeedsDriveAuth(true);
      return;
    }
    setDownloadingId(file.id);
    setErrorMsg('');
    try {
      const text = await downloadDriveJsonFile(token, file.id);
      onSelectFile(file.name, text);
      onClose();
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        setNeedsDriveAuth(true);
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Dosya Google Drive üzerinden okunamadı.');
      }
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Google Drive'dan JSON Dosyası Seç"
      subtitle="Drive hesabınızdaki .json uzantılı veritabanı veya soru dosyalarını seçip doğrudan yükleyin."
      footer={
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-xs font-medium cursor-pointer"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          Kapat
        </button>
      }
    >
      <div className="space-y-4">
        {errorMsg && (
          <div
            className="p-3 rounded-lg text-xs leading-relaxed"
            style={{
              backgroundColor: 'var(--status-error-bg)',
              border: '1px solid var(--status-error-border)',
              color: 'var(--status-error-text)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {needsDriveAuth ? (
          <div
            className="p-5 rounded-xl text-center space-y-3"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <HardDrive className="w-8 h-8 mx-auto" style={{ color: 'var(--accent-primary)' }} />
            <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Google Drive Bağlantısı Gerekli
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Drive&apos;daki JSON dosyalarınızı salt okunur olarak listeleyip seçebilmek için
              Google hesabınızla izin verin.
            </p>
            <button
              type="button"
              onClick={() => void handleConnectDrive()}
              disabled={loading}
              className="min-h-[42px] px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-4 h-4 shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>{loading ? 'Bağlanıyor...' : 'Google ile Giriş Yap ve Drive\'ı Aç'}</span>
            </button>
          </div>
        ) : (
          <>
            <form onSubmit={handleSearchSubmit} className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Drive'da JSON dosya adı ara..."
                  className="w-full min-h-[38px] pl-8 pr-3 py-1.5 rounded-lg text-xs"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Yenile
              </button>
            </form>

            {loading ? (
              <div
                className="py-8 text-center text-xs flex items-center justify-center gap-2"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: 'var(--accent-primary)' }} />
                <span>Google Drive dosyaları yükleniyor...</span>
              </div>
            ) : files.length === 0 ? (
              <div
                className="py-8 text-center text-xs space-y-1 rounded-lg"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
              >
                <FileJson className="w-6 h-6 mx-auto" style={{ color: 'var(--text-muted)' }} />
                <p>Google Drive&apos;ınızda eşleşen `.json` dosyası bulunamadı.</p>
                <p style={{ color: 'var(--text-muted)' }}>
                  Dosyanın `.json` uzantılı olduğundan ve çöp kutusunda olmadığından emin olun.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                {files.map((file) => {
                  const isBusy = downloadingId === file.id;
                  return (
                    <button
                      key={file.id}
                      type="button"
                      disabled={Boolean(downloadingId)}
                      onClick={() => void handlePickFile(file)}
                      className="w-full p-3 rounded-lg flex items-center justify-between gap-3 text-left cursor-pointer transition-colors disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileJson
                          className="w-4 h-4 shrink-0"
                          style={{ color: 'var(--accent-primary)' }}
                        />
                        <div className="min-w-0">
                          <div
                            className="text-xs font-semibold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {file.name}
                          </div>
                          <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                            {new Date(file.modifiedTime).toLocaleString('tr-TR')}
                            {file.sizeBytes ? ` · ${formatFileSize(file.sizeBytes)}` : ''}
                          </div>
                        </div>
                      </div>
                      <span
                        className="text-xs font-semibold shrink-0"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        {isBusy ? 'İndiriliyor...' : 'Seç'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
