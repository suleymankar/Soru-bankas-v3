import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart2,
  ClipboardList,
  Database,
  Palette,
  Sliders,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { AdminAnalyticsPanel } from './AdminAnalyticsPanel';
import { AdminContentStudio } from './AdminContentStudio';
import { AdminPolicyCockpit, AdminTelemetryCenter } from './AdminPolicyAndTelemetry';
import {
  AdminAuditLogPanel,
  AdminHealthCheckPanel,
  AdminThemeStudio,
} from './AdminThemeAuditHealth';

type AdminTab = 'content' | 'analytics' | 'policy' | 'telemetry' | 'theme' | 'audit' | 'health';

export const AdminModule: React.FC = () => {
  const { adminEditQuestionId, clearAdminEditQuestionId } = useApp();
  const [activeTab, setActiveTab] = useState<AdminTab>('content');
  const [localEditId, setLocalEditId] = useState<string | null>(null);

  useEffect(() => {
    if (adminEditQuestionId) {
      setLocalEditId(adminEditQuestionId);
      setActiveTab('content');
      clearAdminEditQuestionId();
    }
  }, [adminEditQuestionId, clearAdminEditQuestionId]);

  const handleJumpToQuestion = (questionId: string) => {
    setLocalEditId(questionId);
    setActiveTab('content');
  };

  const tabs: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] =
    [
      { id: 'content', label: 'İçerik, Excel & Toplu Düzenle', icon: Database },
      { id: 'analytics', label: 'Üye & Soru İstatistikleri', icon: Users },
      { id: 'policy', label: 'Politika & Kalibrasyon', icon: Sliders },
      { id: 'telemetry', label: 'Telemetri & Bildirimler', icon: BarChart2 },
      { id: 'theme', label: 'Tema & Sözlük', icon: Palette },
      { id: 'audit', label: 'Denetim Kaydı', icon: ClipboardList },
      { id: 'health', label: 'Sistem Sağlığı (9 Test)', icon: Activity },
    ];

  return (
    <div className="space-y-6 max-w-6xl">
      <header>
        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
          Kodsuz Yönetim Stüdyosu · Sıfır Yeniden Yazım Evrensel Çekirdek
        </div>
        <h1 className="text-2xl font-bold mt-1" style={{ color: 'var(--text-primary)' }}>
          Admin Stüdyosu
        </h1>
      </header>

      <div className="flex flex-wrap gap-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className="min-h-[42px] px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-card)',
                border: `1px solid ${active ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
                color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeTab === 'content' && (
        <AdminContentStudio
          deepLinkQuestionId={localEditId}
          onClearDeepLink={() => setLocalEditId(null)}
        />
      )}
      {activeTab === 'analytics' && (
        <AdminAnalyticsPanel onEditQuestion={handleJumpToQuestion} />
      )}
      {activeTab === 'policy' && <AdminPolicyCockpit />}
      {activeTab === 'telemetry' && (
        <AdminTelemetryCenter onEditQuestion={handleJumpToQuestion} />
      )}
      {activeTab === 'theme' && <AdminThemeStudio />}
      {activeTab === 'audit' && <AdminAuditLogPanel />}
      {activeTab === 'health' && <AdminHealthCheckPanel />}
    </div>
  );
};
