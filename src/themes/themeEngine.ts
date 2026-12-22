import type { ExperienceMode, PaletteId, ThemeManifest } from '../types';

export interface PaletteMeta {
  id: PaletteId;
  name: string;
  shortName: string;
  description: string;
  previewBg: string;
  previewCard: string;
  previewAccent: string;
}

export const PALETTES: PaletteMeta[] = [
  {
    id: 'amoled',
    name: 'Gece / AMOLED',
    shortName: 'AMOLED',
    description: 'Tam koyu zemin, yüksek kontrastlı göz yormayan yumuşak metin',
    previewBg: '#06080c',
    previewCard: '#0e131b',
    previewAccent: '#38bdf8',
  },
  {
    id: 'paper',
    name: 'Kağıt / Gündüz',
    shortName: 'Kağıt',
    description: 'Kırık beyaz ders kitabı zemini ve koyu antrasit tipografi',
    previewBg: '#f6f7f9',
    previewCard: '#ffffff',
    previewAccent: '#0369a1',
  },
  {
    id: 'sepia',
    name: 'Sepya / Odak',
    shortName: 'Sepya',
    description: 'Uzun çalışma seansları için sıcak e-okuyucu parşömen tonları',
    previewBg: '#f4ecd8',
    previewCard: '#fbf6e8',
    previewAccent: '#8a4b16',
  },
  {
    id: 'high-contrast',
    name: 'Yüksek Kontrast',
    shortName: 'Kontrast',
    description: 'Keskin kenarlıklar ve maksimum erişilebilirlik görünürlüğü',
    previewBg: '#000000',
    previewCard: '#0a0a0a',
    previewAccent: '#ffdd00',
  },
];

export const EDITABLE_THEME_TOKENS: { key: string; label: string; group: string }[] = [
  { key: '--bg-primary', label: 'Ana Zemin', group: 'Yüzeyler' },
  { key: '--bg-card', label: 'Kart Yüzeyi', group: 'Yüzeyler' },
  { key: '--bg-elevated', label: 'Yükseltilmiş Yüzey', group: 'Yüzeyler' },
  { key: '--text-primary', label: 'Ana Metin', group: 'Tipografi' },
  { key: '--text-secondary', label: 'İkincil Metin', group: 'Tipografi' },
  { key: '--accent-primary', label: 'Vurgu Rengi', group: 'Etkileşim' },
  { key: '--border-subtle', label: 'İnce Sınır Çizgisi', group: 'Etkileşim' },
  { key: '--chart-curve-1', label: 'Grafik Eğrisi 1', group: 'Grafikler' },
  { key: '--chart-curve-2', label: 'Grafik Eğrisi 2', group: 'Grafikler' },
];

export const ADULT_ACADEMIC_TONE: Record<string, string> = {
  feedback_correct: 'Doğru yanıt. İktisadi gerekçe ve çeldirici notlarını inceleyebilirsiniz.',
  feedback_wrong: 'Yanlış yanıt. Soru otomatik olarak Hata Defterinize eklendi.',
  calibration_badge: 'Yeni Soru — İlk Puanlayanlardan Ol',
  session_complete_title: 'Çalışma Oturumu Tamamlandı',
  session_complete_subtitle: 'Performansınız Kişisel Durum Takip ekranına işlendi.',
  hint_button: 'İpucu Göster',
  report_button: 'Soru Bildir',
  review_mark: 'Hata Defterine Ekle',
  review_marked: 'Hata Defterinde',
  weak_topic_label: 'Zayıf Konu',
  due_review_label: 'Tekrar Zamanı',
};

export const EXPERIENCE_MANIFESTS: Record<ExperienceMode, ThemeManifest> = {
  adult_academic: {
    id: 'adult_academic',
    name: 'Yetişkin / Akademik (KPSS)',
    description: 'Keskin hatlar, yüksek bilgi yoğunluğu, akademik dil ve çeldirici analizi.',
    density: 'compact',
    toneDictionary: ADULT_ACADEMIC_TONE,
    supportedSlots: ['question_footer_slot', 'session_complete_slot'],
  },
  high_school: {
    id: 'high_school',
    name: 'Lise / YKS (Gelecek Faz)',
    description: 'Hedef odaklı, tempolu çalışma ve konu rozetleri için eklenti yuvası destekli kabuk.',
    density: 'comfortable',
    toneDictionary: {
      ...ADULT_ACADEMIC_TONE,
      feedback_correct: 'Harika, doğru çözdün! Çözüm adımlarını kontrol et.',
      feedback_wrong: 'Bu soru seni biraz zorladı, Hata Defterine kaydedildi.',
    },
    supportedSlots: ['question_footer_slot', 'session_complete_slot'],
  },
  primary: {
    id: 'primary',
    name: 'İlköğretim (Gelecek Faz)',
    description: 'Oyunlaştırılmış geri bildirim ve mini rozet yuvalarına hazır kabuk.',
    density: 'spacious',
    toneDictionary: {
      ...ADULT_ACADEMIC_TONE,
      feedback_correct: 'Süpersin! Doğru cevabı buldun.',
      feedback_wrong: 'Sorun değil, çözümüne bakıp tekrar deneyelim.',
    },
    supportedSlots: ['question_footer_slot', 'session_complete_slot'],
  },
};

export function translateTone(
  key: string,
  mode: ExperienceMode,
  customOverrides: Record<string, string> = {},
): string {
  if (customOverrides[key] !== undefined && customOverrides[key].trim() !== '') {
    return customOverrides[key];
  }
  const manifest = EXPERIENCE_MANIFESTS[mode] ?? EXPERIENCE_MANIFESTS.adult_academic;
  return manifest.toneDictionary[key] ?? ADULT_ACADEMIC_TONE[key] ?? key;
}

const APPLIED_CUSTOM_KEYS = new Set<string>();

export function applyThemeToDocument(
  palette: PaletteId,
  customThemeTokens: Partial<Record<PaletteId, Record<string, string>>> = {},
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', palette);

  // Önce önceki özel değişkenleri temizle
  APPLIED_CUSTOM_KEYS.forEach((k) => {
    root.style.removeProperty(k);
  });
  APPLIED_CUSTOM_KEYS.clear();

  const overrides = customThemeTokens[palette];
  if (overrides) {
    for (const [tokenKey, value] of Object.entries(overrides)) {
      if (tokenKey.startsWith('--') && value.trim() !== '') {
        root.style.setProperty(tokenKey, value.trim());
        APPLIED_CUSTOM_KEYS.add(tokenKey);
      }
    }
  }
}
