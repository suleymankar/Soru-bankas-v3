import React, { useMemo, useState } from 'react';
import { Headphones, Plus, Send } from 'lucide-react';
import { platformAdapter, supportAdapter } from '../../adapters';
import { useApp } from '../../context/AppContext';
import { eventBus } from '../../core/eventBus';
import type { SupportCategory, SupportTicketStatus } from '../../types';

const CATEGORY_LABELS: Record<SupportCategory, string> = {
  content_error: 'İçerik / Soru Hatası',
  technical_bug: 'Teknik Sorun',
  account_tier: 'Hesap / Paket Bilgisi',
  suggestion: 'Öneri ve Geri Bildirim',
};

const STATUS_LABELS: Record<SupportTicketStatus, string> = {
  open: 'Açık',
  in_review: 'İnceleniyor',
  answered: 'Yanıtlandı',
  resolved: 'Çözüldü',
  escalated: 'Admin İncelemesinde',
};

export const SupportModule: React.FC = () => {
  const { community, preferences, updateCommunity, syncSupportTicket, notify } = useApp();
  const [category, setCategory] = useState<SupportCategory>('content_error');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');

  const myTickets = useMemo(
    () => community.supportTickets.filter((t) => t.userId === community.profile.userId),
    [community.profile.userId, community.supportTickets],
  );

  const selectedTicket = myTickets.find((t) => t.id === selectedTicketId) ?? myTickets[0] ?? null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (subject.trim().length < 4 || body.trim().length < 8) {
      notify('Lütfen konu başlığını ve mesaj detayını eksiksiz doldurun.', 'warning');
      return;
    }

    const ticket = supportAdapter.createTicket({
      profile: community.profile,
      category,
      subject,
      body,
      theme: preferences.selectedPalette,
    });

    updateCommunity((prev) => ({
      ...prev,
      supportTickets: [ticket, ...prev.supportTickets],
    }));
    syncSupportTicket(ticket, true);

    eventBus.emit('onSupportSubmitted', { ticketId: ticket.id, category });
    setSubject('');
    setBody('');
    setSelectedTicketId(ticket.id);
    notify(`Destek talebiniz (${ticket.id}) oluşturuldu.`, 'success');
  };

  const handleReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    const updatedList = supportAdapter.appendReply(
      community.supportTickets,
      selectedTicket.id,
      'student',
      community.profile.username,
      replyText,
      'open',
    );
    const updatedTicket = updatedList.find((t) => t.id === selectedTicket.id);
    updateCommunity((prev) => ({
      ...prev,
      supportTickets: updatedList,
    }));
    if (updatedTicket) {
      syncSupportTicket(updatedTicket, false);
    }
    setReplyText('');
    notify('Yanıtınız destek talebine eklendi.', 'success');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <header>
        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Doğrudan Destek Bilet Merkezi · Sistem Bilgisi Otomatik Eklenir
        </div>
        <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
          Destek Talebi Merkezi
        </h1>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Yeni Bilet Formu */}
        <section
          className="lg:col-span-5 rounded-xl p-5 space-y-4 self-start"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Yeni Destek Talebi Aç
            </h2>
          </div>

          <form onSubmit={handleCreate} className="space-y-3">
            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Kategori
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportCategory)}
                className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Konu Başlığı
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Örn. mikro-0002 sorusundaki grafik"
                className="w-full min-h-[42px] px-3 py-2 rounded-lg text-sm"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Açıklama
              </label>
              <textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Karşılaştığınız durumu kısaca yazın..."
                className="w-full px-3 py-2 rounded-lg text-sm"
                style={{
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
              Otomatik eklenen tanılama: Tema={preferences.selectedPalette} · Ekran=
              {platformAdapter.getViewportLabel()} · Sürüm={platformAdapter.appVersion}
            </div>

            <button
              type="submit"
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-contrast)',
              }}
            >
              Destek Talebini Gönder
            </button>
          </form>
        </section>

        {/* Mevcut Biletlerim ve Mesajlaşma */}
        <section
          className="lg:col-span-7 rounded-xl p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
              Taleplerim ({myTickets.length})
            </h2>
          </div>

          {myTickets.length === 0 ? (
            <div className="py-8 text-center text-sm space-y-2" style={{ color: 'var(--text-secondary)' }}>
              <Headphones className="w-7 h-7 mx-auto" style={{ color: 'var(--text-muted)' }} />
              <p>Henüz açılmış bir destek talebiniz yok.</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {myTickets.map((tk) => {
                  const active = selectedTicket?.id === tk.id;
                  return (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => setSelectedTicketId(tk.id)}
                      className="px-3 py-2 rounded-lg text-xs text-left cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                        border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div className="font-mono-num font-semibold">{tk.id}</div>
                      <div className="truncate max-w-[180px]" style={{ color: 'var(--text-secondary)' }}>
                        {tk.subject}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedTicket && (
                <div
                  className="rounded-lg p-4 space-y-4"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pb-3"
                    style={{ borderBottom: '1px solid var(--border-subtle)' }}
                  >
                    <div>
                      <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {selectedTicket.subject}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {selectedTicket.id} · {CATEGORY_LABELS[selectedTicket.category]} · Durum:{' '}
                        <strong style={{ color: 'var(--accent-primary)' }}>
                          {STATUS_LABELS[selectedTicket.status]}
                        </strong>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 max-h-72 overflow-y-auto">
                    {selectedTicket.messages.map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-lg text-xs leading-relaxed"
                        style={{
                          backgroundColor:
                            m.senderRole === 'student' ? 'var(--bg-card)' : 'var(--accent-soft)',
                          border: '1px solid var(--border-subtle)',
                        }}
                      >
                        <div className="flex justify-between mb-1" style={{ color: 'var(--text-muted)' }}>
                          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {m.senderName} ({m.senderRole === 'student' ? 'Öğrenci' : 'Destek Ekibi'})
                          </span>
                          <span className="font-mono-num">
                            {new Date(m.createdAt).toLocaleDateString('tr-TR')}
                          </span>
                        </div>
                        <p style={{ color: 'var(--text-primary)' }}>{m.body}</p>
                      </div>
                    ))}
                  </div>

                  {selectedTicket.status !== 'resolved' && (
                    <form onSubmit={handleReply} className="flex gap-2">
                      <input
                        type="text"
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Takip mesajı yazın..."
                        className="flex-1 min-h-[42px] px-3 py-2 rounded-lg text-sm"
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
                        Gönder
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
