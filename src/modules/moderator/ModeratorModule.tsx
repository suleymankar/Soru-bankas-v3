import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Send, ShieldAlert, UserCheck } from 'lucide-react';
import { supportAdapter } from '../../adapters';
import { Modal } from '../../components/Modal';
import { useApp } from '../../context/AppContext';
import type { SupportTicketStatus } from '../../types';

const CANNED_REPLIES = [
  'Geri bildiriminiz için teşekkür ederiz. İlgili soru içerik ekibimiz tarafından incelemeye alındı.',
  'Ücretsiz pakette kalibrasyon politikası gereği blok bazlı harmanlama uygulanır; Premium pakette saf puanlanmış havuz açılır.',
  'Teknik ekip bildirdiğiniz ekran bilgisiyle sorunu kontrol etmektedir; gelişme olduğunda buradan bilgi vereceğiz.',
  'Talebiniz çözümlenmiştir. İyi çalışmalar dileriz.',
];

const STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Açık',
  in_review: 'İnceleniyor',
  answered: 'Yanıtlandı',
  resolved: 'Çözüldü',
  escalated: 'Admin Onayında',
};

export const ModeratorModule: React.FC = () => {
  const { community, updateCommunity, syncSupportTicket, appendAuditLog, notify } = useApp();
  const [statusFilter, setStatusFilter] = useState<'all' | SupportTicketStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(
    community.supportTickets[0]?.id ?? null,
  );
  const [replyBody, setReplyBody] = useState('');
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameReason, setRenameReason] = useState(
    'Kullanıcı adınız topluluk kurallarına aykırı ifade veya iletişim bilgisi içeriyor.',
  );

  const filteredTickets = useMemo(() => {
    if (statusFilter === 'all') return community.supportTickets;
    return community.supportTickets.filter((t) => t.status === statusFilter);
  }, [community.supportTickets, statusFilter]);

  const activeTicket =
    filteredTickets.find((t) => t.id === selectedId) ?? filteredTickets[0] ?? null;

  const userSummary = useMemo(() => {
    if (!activeTicket) return null;
    const lb = community.leaderboard.find((l) => l.userId === activeTicket.userId);
    const isLocalUser = activeTicket.userId === community.profile.userId;
    return {
      username: activeTicket.username,
      isLocalUser,
      tier: isLocalUser ? community.profile.tier : 'free',
      solvedCount: lb?.solvedCount ?? 0,
      accuracyPercent: lb?.accuracyPercent ?? 0,
    };
  }, [activeTicket, community.leaderboard, community.profile.tier, community.profile.userId]);

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicket || !replyBody.trim()) return;
    const updatedList = supportAdapter.appendReply(
      community.supportTickets,
      activeTicket.id,
      community.profile.role,
      community.profile.username,
      replyBody,
      'answered',
    );
    const updatedTicket = updatedList.find((t) => t.id === activeTicket.id);
    updateCommunity((prev) => ({
      ...prev,
      supportTickets: updatedList,
    }));
    if (updatedTicket) {
      syncSupportTicket(updatedTicket, false);
    }
    appendAuditLog('BILET_YANIT', activeTicket.id, `Yanıt gönderildi (${activeTicket.username}).`);
    setReplyBody('');
    notify('Yanıt kullanıcıya iletildi.', 'success');
  };

  const handleUpdateStatus = (nextStatus: SupportTicketStatus) => {
    if (!activeTicket) return;
    const updatedTicket = {
      ...activeTicket,
      status: nextStatus,
      escalatedToAdmin: nextStatus === 'escalated' ? true : activeTicket.escalatedToAdmin,
      updatedAt: new Date().toISOString(),
    };
    updateCommunity((prev) => ({
      ...prev,
      supportTickets: prev.supportTickets.map((t) =>
        t.id === activeTicket.id ? updatedTicket : t,
      ),
    }));
    syncSupportTicket(updatedTicket, false);
    appendAuditLog(
      nextStatus === 'escalated' ? 'ADMIN_ESKALASYON' : 'BILET_DURUM',
      activeTicket.id,
      `Durum "${STATUS_LABELS[nextStatus]}" olarak güncellendi.`,
    );
    notify(`Bilet durumu "${STATUS_LABELS[nextStatus]}" yapıldı.`, 'info');
  };

  const handleForceRename = () => {
    if (!activeTicket) return;
    const isLocal = activeTicket.userId === community.profile.userId;
    if (isLocal) {
      updateCommunity((prev) => ({
        ...prev,
        profile: {
          ...prev.profile,
          forceRename: true,
          forceRenameReason: renameReason,
          updatedAt: new Date().toISOString(),
        },
      }));
    }
    appendAuditLog(
      'FORCE_RENAME',
      activeTicket.username,
      `Zorunlu ad değiştirme kalkanı tetiklendi: ${renameReason}`,
    );
    setRenameModalOpen(false);
    notify(
      isLocal
        ? 'Zorunlu ad değiştirme kalkanı aktif oturumda tetiklendi.'
        : `${activeTicket.username} için zorunlu ad değiştirme bayrağı kaydedildi.`,
      'warning',
    );
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Destek Masası · Hazır Şablonlar · ForceRename ve Admin Eskalasyon
          </div>
          <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
            Moderatör Destek Masası
          </h1>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(['all', 'open', 'in_review', 'answered', 'escalated', 'resolved'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor:
                    statusFilter === st ? 'var(--accent-soft)' : 'var(--bg-card)',
                  border: `1px solid ${
                    statusFilter === st ? 'var(--accent-primary)' : 'var(--border-subtle)'
                  }`,
                  color:
                    statusFilter === st ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                {st === 'all' ? 'Tümü' : STATUS_LABELS[st]}
              </button>
            ),
          )}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Bilet Listesi */}
        <section
          className="lg:col-span-4 rounded-xl p-3 space-y-2 self-start"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          {filteredTickets.length === 0 ? (
            <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
              Bu filtrede destek talebi yok.
            </div>
          ) : (
            filteredTickets.map((tk) => {
              const active = activeTicket?.id === tk.id;
              return (
                <button
                  key={tk.id}
                  type="button"
                  onClick={() => setSelectedId(tk.id)}
                  className="w-full p-3 rounded-lg text-left space-y-1 cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-mono-num">
                    <span style={{ color: 'var(--text-primary)' }} className="font-semibold">
                      {tk.id}
                    </span>
                    <span style={{ color: 'var(--accent-primary)' }}>
                      {STATUS_LABELS[tk.status]}
                    </span>
                  </div>
                  <div className="text-sm font-medium truncate" style={{ color: 'var(--text-primary)' }}>
                    {tk.subject}
                  </div>
                  <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {tk.username} · {tk.metadata.theme} · {tk.metadata.viewport}
                  </div>
                </button>
              );
            })
          )}
        </section>

        {/* Bilet Detay + Kullanıcı Özeti + Aksiyonlar */}
        <section
          className="lg:col-span-8 rounded-xl p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          {!activeTicket ? (
            <div className="py-12 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              İncelemek için soldan bir destek talebi seçin.
            </div>
          ) : (
            <>
              {/* Kullanıcı Özet Kartı */}
              {userSummary && (
                <div
                  className="rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-2.5 text-xs">
                    <UserCheck className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                    <div>
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {userSummary.username}
                      </span>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        · Çözülen: {userSummary.solvedCount} · Doğruluk: %
                        {userSummary.accuracyPercent} · Cihaz: {activeTicket.metadata.buildTarget} (
                        {activeTicket.metadata.viewport})
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRenameModalOpen(true)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--status-warn-bg)',
                        border: '1px solid var(--status-warn-border)',
                        color: 'var(--status-warn-text)',
                      }}
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Zorunlu Ad Değiştir (forceRename)
                    </button>

                    <button
                      type="button"
                      onClick={() => handleUpdateStatus('escalated')}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border-strong)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      Admin Onayına Aktar
                    </button>
                  </div>
                </div>
              )}

              {/* Durum Çubuğu */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {activeTicket.subject}
                </h2>
                <div className="flex items-center gap-1.5">
                  {(['in_review', 'answered', 'resolved'] as SupportTicketStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleUpdateStatus(st)}
                      className="px-2.5 py-1 rounded text-xs cursor-pointer"
                      style={{
                        backgroundColor:
                          activeTicket.status === st
                            ? 'var(--accent-primary)'
                            : 'var(--bg-elevated)',
                        color:
                          activeTicket.status === st
                            ? 'var(--accent-contrast)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Mesaj Geçmişi */}
              <div className="space-y-2.5 max-h-64 overflow-y-auto">
                {activeTicket.messages.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-lg text-xs leading-relaxed"
                    style={{
                      backgroundColor:
                        m.senderRole === 'student' ? 'var(--bg-elevated)' : 'var(--accent-soft)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div className="flex justify-between mb-1" style={{ color: 'var(--text-muted)' }}>
                      <strong style={{ color: 'var(--text-primary)' }}>{m.senderName}</strong>
                      <span className="font-mono-num">
                        {new Date(m.createdAt).toLocaleString('tr-TR')}
                      </span>
                    </div>
                    <p style={{ color: 'var(--text-primary)' }}>{m.body}</p>
                  </div>
                ))}
              </div>

              {/* Hazır Yanıt Şablonları */}
              <div className="space-y-1.5">
                <div className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  Hazır Yanıt Şablonları
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CANNED_REPLIES.map((tpl, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setReplyBody(tpl)}
                      className="px-2.5 py-1.5 rounded text-xs text-left cursor-pointer max-w-xs truncate"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Şablon {i + 1}: {tpl.slice(0, 42)}...
                    </button>
                  ))}
                </div>
              </div>

              {/* Yanıt Formu */}
              <form onSubmit={handleSendReply} className="space-y-2">
                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder="Öğrenciye yanıt yazın..."
                  className="w-full px-3 py-2 rounded-lg text-sm"
                  style={{
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-contrast)',
                  }}
                >
                  <Send className="w-3.5 h-3.5" />
                  Yanıtı Gönder
                </button>
              </form>
            </>
          )}
        </section>
      </div>

      {/* ForceRename Onay Modalı */}
      <Modal
        open={renameModalOpen}
        onClose={() => setRenameModalOpen(false)}
        title="Zorunlu Kullanıcı Adı Değişikliği (forceRename)"
        subtitle="Bu işlem kullanıcının bir sonraki adımında zorunlu ad yenileme kalkanını açar ve Denetim Kaydına işlenir."
        footer={
          <>
            <button
              type="button"
              onClick={() => setRenameModalOpen(false)}
              className="px-4 py-2 rounded-lg text-sm cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              İptal
            </button>
            <button
              type="button"
              onClick={handleForceRename}
              className="px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--status-warn-text)',
                color: 'var(--bg-primary)',
              }}
            >
              Kalkanı Tetikle
            </button>
          </>
        }
      >
        <div className="space-y-2">
          <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            Kullanıcıya Gösterilecek Gerekçe
          </label>
          <textarea
            rows={3}
            value={renameReason}
            onChange={(e) => setRenameReason(e.target.value)}
            className="w-full px-3 py-2 rounded-lg text-sm"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>
      </Modal>
    </div>
  );
};
