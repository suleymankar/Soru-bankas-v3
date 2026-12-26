import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart2,
  BookOpen,
  ClipboardList,
  FileSpreadsheet,
  FolderTree,
  Layers,
  Palette,
  PlusCircle,
  Sliders,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel';
import { AdminContentStudio, type AdminContentSubTab } from './AdminContentStudio';
import { AdminPolicyCockpit, AdminTelemetryCenter } from './AdminPolicyAndTelemetry';
import {
  AdminAuditLogPanel,
  AdminHealthCheckPanel,
  AdminThemeStudio,
} from './AdminThemeAuditHealth';

type AdminSectionId =
  | 'content_taxonomy'
  | 'content_pool'
  | 'content_excel'
  | 'content_single'
  | 'content_summaries'
  | 'analytics'
  | 'telemetry'
  | 'policy'
  | 'theme'
  | 'audit'
  | 'health';

type AdminGroupId = 'content' | 'insights' | 'config' | 'system';

interface AdminNavItem {
  id: AdminSectionId;
  groupId: AdminGroupId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  contentSubTab?: AdminContentSubTab;
}

interface AdminNavGroup {
  id: AdminGroupId;
  label: string;
  items: AdminNavItem[];
}

const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: 'content',
    label: 'İçerik Yönetimi',
    items: [
      {
        id: 'content_taxonomy',
        groupId: 'content',
        label: 'Müfredat & Yedekleme',
        description: 'Ünite ve alt başlık ağacını yönetin; tam JSON veritabanını yedekleyip güncelleyin.',
        icon: FolderTree,
        contentSubTab: 'taxonomy',
      },
      {
        id: 'content_pool',
        groupId: 'content',
        label: 'Soru Havuzu',
        description: 'Mevcut soruları filtreleyin, arayın ve toplu olarak düzenleyin.',
        icon: Layers,
        contentSubTab: 'pool',
      },
      {
        id: 'content_excel',
        groupId: 'content',
        label: 'Toplu Soru Ekle',
        description: 'Excel, E-Tablo veya JSON sorularını önce kontrol edip ardından havuza yükleyin.',
        icon: FileSpreadsheet,
        contentSubTab: 'excel',
      },
      {
        id: 'content_single',
        groupId: 'content',
        label: 'Tekli Soru Editörü',
        description: 'Tek bir soru oluşturun veya mevcut bir soruyu canlı önizleme ile düzenleyin.',
        icon: PlusCircle,
        contentSubTab: 'single',
      },
      {
        id: 'content_summaries',
        groupId: 'content',
        label: 'Konu Özetleri',
        description: 'Konu özetlerini topluca içe aktarın veya tekil özet editöründe güncelleyin.',
        icon: BookOpen,
        contentSubTab: 'summaries',
      },
    ],
  },
  {
    id: 'insights',
    label: 'Analiz & Üyeler',
    items: [
      {
        id: 'analytics',
        groupId: 'insights',
        label: 'Üye & Soru İstatistikleri',
        description: 'Kayıtlı üyeleri, çözüm performansını ve soru istatistik yedeklerini yönetin.',
        icon: Users,
      },
      {
        id: 'telemetry',
        groupId: 'insights',
        label: 'Telemetri & Bildirimler',
        description: 'Soru zorluk kalibrasyonlarını ve kullanıcı geri bildirimlerini inceleyin.',
        icon: BarChart2,
      },
    ],
  },
  {
    id: 'config',
    label: 'Sınav & Görünüm',
    items: [
      {
        id: 'policy',
        groupId: 'config',
        label: 'Havuz Politikası',
        description: 'Soru dağıtım yüzdelerini, kalibrasyon eşiğini ve paket kotalarını ayarlayın.',
        icon: Sliders,
      },
      {
        id: 'theme',
        groupId: 'config',
        label: 'Tema & Sözlük',
        description: 'Renk değişkenlerini ve arayüz metin sözlüğünü özelleştirin.',
        icon: Palette,
      },
    ],
  },
  {
    id: 'system',
    label: 'Sistem & Güvenlik',
    items: [
      {
        id: 'audit',
        groupId: 'system',
        label: 'Denetim Kaydı',
        description: 'Yönetici ve moderatör işlemlerinin kronolojik kayıtlarını görüntüleyin.',
        icon: ClipboardList,
      },
      {
        id: 'health',
        groupId: 'system',
        label: 'Sistem Sağlığı',
        description: '9 maddelik mimari doğrulama ve veri bütünlüğü testini çalıştırın.',
        icon: Activity,
      },
    ],
  },
];

const ALL_ADMIN_ITEMS: AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

const CONTENT_SUBTAB_TO_SECTION: Record<AdminContentSubTab, AdminSectionId> = {
  taxonomy: 'content_taxonomy',
  pool: 'content_pool',
  excel: 'content_excel',
  single: 'content_single',
  summaries: 'content_summaries',
};

export const AdminModule: React.FC = () => {
  const { content, community, telemetry, adminEditQuestionId, clearAdminEditQuestionId } = useApp();
  const [activeSection, setActiveSection] = useState<AdminSectionId>('content_pool');
  const [localEditId, setLocalEditId] = useState<string | null>(null);

  useEffect(() => {
    if (adminEditQuestionId) {
      setLocalEditId(adminEditQuestionId);
      setActiveSection('content_single');
      clearAdminEditQuestionId();
    }
  }, [adminEditQuestionId, clearAdminEditQuestionId]);

  const handleJumpToQuestion = (questionId: string) => {
    setLocalEditId(questionId);
    setActiveSection('content_single');
  };

  const activeItem =
    ALL_ADMIN_ITEMS.find((item) => item.id === activeSection) ?? ALL_ADMIN_ITEMS[0];
  const activeGroup =
    ADMIN_NAV_GROUPS.find((group) => group.id === activeItem.groupId) ?? ADMIN_NAV_GROUPS[0];

  const openFeedbackCount = (telemetry.feedbacks ?? []).filter((f) => f.status === 'open').length;

  const getCountHint = (id: AdminSectionId): number | undefined => {
    if (id === 'content_pool') return content.questions.length;
    if (id === 'content_summaries') return Object.keys(content.summaries ?? {}).length;
    if (id === 'telemetry' && openFeedbackCount > 0) return openFeedbackCount;
    if (id === 'audit' && community.auditLogs.length > 0) return community.auditLogs.length;
    return undefined;
  };

  const handleSelectGroup = (groupId: AdminGroupId) => {
    const group = ADMIN_NAV_GROUPS.find((g) => g.id === groupId);
    if (!group || group.items.length === 0) return;
    if (activeItem.groupId !== groupId) {
      setActiveSection(group.items[0].id);
    }
  };

  return (
    <div className="space-y-5 max-w-7xl">
      {/* Üst Başlık */}
      <header
        className="pb-4 flex flex-wrap items-end justify-between gap-3"
        style={{ borderBottom: '1px solid var(--border-subtle)' }}
      >
        <div className="space-y-1">
          <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Admin Stüdyosu · {activeGroup.label}
          </div>
          <h1
            className="text-2xl font-bold font-display tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {activeItem.label}
          </h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {activeItem.description}
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono-num"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>
            Soru: <strong style={{ color: 'var(--text-primary)' }}>{content.questions.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Ünite: <strong style={{ color: 'var(--text-primary)' }}>{content.topics.length}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Özet:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {Object.keys(content.summaries ?? {}).length}
            </strong>
          </span>
        </div>
      </header>

      {/* Mobil / Tablet: 2 Katmanlı Hiyerarşik Seçici (Ana Grup -> Alt Bölüm) */}
      <div className="lg:hidden space-y-2.5">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Yönetim ana grupları">
          {ADMIN_NAV_GROUPS.map((group) => {
            const isGroupActive = group.id === activeGroup.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={isGroupActive}
                onClick={() => handleSelectGroup(group.id)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                style={{
                  backgroundColor: isGroupActive ? 'var(--accent-primary)' : 'var(--bg-card)',
                  border: `1px solid ${
                    isGroupActive ? 'var(--accent-primary)' : 'var(--border-subtle)'
                  }`,
                  color: isGroupActive ? 'var(--accent-contrast)' : 'var(--text-secondary)',
                }}
              >
                {group.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap gap-1.5" aria-label={`${activeGroup.label} bölümleri`}>
          {activeGroup.items.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeSection;
            const hint = getCountHint(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                  border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                  color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
                {hint !== undefined && (
                  <span className="font-mono-num text-[11px] opacity-80">({hint})</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Masaüstü: Sol Gruplanmış Hiyerarşi Menüsü + Sağ Çalışma Alanı */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside
          className="hidden lg:block lg:col-span-3 lg:sticky lg:top-4 rounded-xl p-3 space-y-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border-subtle)',
          }}
          aria-label="Admin Stüdyosu hiyerarşisi"
        >
          {ADMIN_NAV_GROUPS.map((group, gIdx) => (
            <div
              key={group.id}
              className={gIdx > 0 ? 'pt-3 space-y-1' : 'space-y-1'}
              style={gIdx > 0 ? { borderTop: '1px solid var(--border-subtle)' } : undefined}
            >
              <div
                className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = item.id === activeSection;
                  const hint = getCountHint(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveSection(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className="w-full min-h-[38px] px-2.5 py-2 rounded-lg text-xs font-medium flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                        color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                      }}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {hint !== undefined && (
                        <span
                          className="text-[11px] font-mono-num shrink-0"
                          style={{
                            color: active ? 'var(--accent-primary)' : 'var(--text-muted)',
                          }}
                        >
                          {hint}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        <section className="lg:col-span-9 min-w-0">
          {activeItem.contentSubTab && (
            <AdminContentStudio
              deepLinkQuestionId={localEditId}
              onClearDeepLink={() => setLocalEditId(null)}
              activeSubTab={activeItem.contentSubTab}
              onSubTabChange={(nextSubTab) =>
                setActiveSection(CONTENT_SUBTAB_TO_SECTION[nextSubTab])
              }
              hideInternalTabs
            />
          )}
          {activeSection === 'analytics' && (
            <AdminAnalyticsPanel onEditQuestion={handleJumpToQuestion} />
          )}
          {activeSection === 'policy' && <AdminPolicyCockpit />}
          {activeSection === 'telemetry' && (
            <AdminTelemetryCenter onEditQuestion={handleJumpToQuestion} />
          )}
          {activeSection === 'theme' && <AdminThemeStudio />}
          {activeSection === 'audit' && <AdminAuditLogPanel />}
          {activeSection === 'health' && <AdminHealthCheckPanel />}
        </section>
      </div>
    </div>
  );
};
