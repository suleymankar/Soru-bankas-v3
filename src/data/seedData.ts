import type {
  ContentStore,
  PoolMixingPolicy,
  PreferencesAndGamificationStore,
  ProgressStore,
  Question,
  SubtopicDefinition,
  TelemetryStore,
  TopicSummary,
  UserAndCommunityStore,
} from '../types';
import { MIKRO_CURRICULUM_SUBTOPICS, MIKRO_CURRICULUM_TOPICS } from './mikroCurriculum';

export const CURRENT_SCHEMA_VERSION = 1;

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function dateKeyDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

/* ---------------- TEMA UYUMLU VEKTÖREL SVG GRAFİKLER ---------------- */

export const SVG_CONSUMER_EQUILIBRIUM = `<svg viewBox="0 0 420 260" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Bütçe Doğrusu ve Farksızlık Eğrisi Dengesi">
  <line x1="52" y1="220" x2="388" y2="220" stroke="var(--chart-axis)" stroke-width="2" />
  <line x1="52" y1="220" x2="52" y2="24" stroke="var(--chart-axis)" stroke-width="2" />
  <polygon points="388,220 378,215 378,225" fill="var(--chart-axis)" />
  <polygon points="52,24 47,34 57,34" fill="var(--chart-axis)" />
  <text x="366" y="242" fill="currentColor" font-size="12" font-weight="600">X Malı</text>
  <text x="16" y="34" fill="currentColor" font-size="12" font-weight="600">Y Malı</text>

  <!-- Bütçe Doğrusu -->
  <line x1="52" y1="56" x2="332" y2="220" stroke="var(--chart-curve-2)" stroke-width="2.4" />
  <text x="278" y="206" fill="var(--chart-curve-2)" font-size="11" font-weight="600">M / Px</text>
  <text x="60" y="56" fill="var(--chart-curve-2)" font-size="11" font-weight="600">M / Py</text>

  <!-- Farksızlık Eğrileri -->
  <path d="M 96 42 Q 145 150 326 172" fill="none" stroke="var(--chart-curve-1)" stroke-width="2.4" />
  <text x="332" y="176" fill="var(--chart-curve-1)" font-size="11" font-weight="600">U₂</text>

  <path d="M 76 74 Q 126 178 292 198" fill="none" stroke="var(--chart-guide)" stroke-width="1.5" stroke-dasharray="4 4" />
  <text x="298" y="202" fill="var(--chart-guide)" font-size="11">U₁</text>

  <!-- Denge Noktası E -->
  <line x1="184" y1="133" x2="184" y2="220" stroke="var(--chart-guide)" stroke-width="1.2" stroke-dasharray="4 3" />
  <line x1="52" y1="133" x2="184" y2="133" stroke="var(--chart-guide)" stroke-width="1.2" stroke-dasharray="4 3" />
  <circle cx="184" cy="133" r="5" fill="var(--chart-curve-1)" />
  <text x="193" y="126" fill="currentColor" font-size="12" font-weight="700">E (MRS = Px / Py)</text>
  <text x="176" y="238" fill="currentColor" font-size="11">X*</text>
  <text x="30" y="137" fill="currentColor" font-size="11">Y*</text>
</svg>`;

export const SVG_PERFECT_COMPETITION = `<svg viewBox="0 0 420 260" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Tam Rekabet Kısa Dönem MC-MR-AC-AVC Dengesi">
  <line x1="52" y1="220" x2="388" y2="220" stroke="var(--chart-axis)" stroke-width="2" />
  <line x1="52" y1="220" x2="52" y2="24" stroke="var(--chart-axis)" stroke-width="2" />
  <polygon points="388,220 378,215 378,225" fill="var(--chart-axis)" />
  <polygon points="52,24 47,34 57,34" fill="var(--chart-axis)" />
  <text x="364" y="242" fill="currentColor" font-size="12" font-weight="600">Miktar (Q)</text>
  <text x="12" y="34" fill="currentColor" font-size="12" font-weight="600">P, C</text>

  <!-- Fiyat / MR Doğrusu -->
  <line x1="52" y1="92" x2="364" y2="92" stroke="var(--chart-curve-2)" stroke-width="2.2" />
  <text x="294" y="84" fill="var(--chart-curve-2)" font-size="11" font-weight="700">P = MR = AR</text>

  <!-- MC Eğrisi -->
  <path d="M 98 188 Q 160 202 222 130 T 308 38" fill="none" stroke="var(--chart-curve-1)" stroke-width="2.5" />
  <text x="313" y="46" fill="var(--chart-curve-1)" font-size="12" font-weight="700">MC</text>

  <!-- AC Eğrisi -->
  <path d="M 106 80 Q 214 176 340 84" fill="none" stroke="var(--chart-axis)" stroke-width="2" />
  <text x="344" y="88" fill="currentColor" font-size="11" font-weight="600">AC</text>

  <!-- AVC Eğrisi -->
  <path d="M 102 146 Q 204 206 330 132" fill="none" stroke="var(--chart-guide)" stroke-width="1.8" stroke-dasharray="5 3" />
  <text x="334" y="136" fill="var(--chart-guide)" font-size="11" font-weight="600">AVC</text>

  <!-- Denge Noktası ve Kâr Alanı -->
  <rect x="52" y="92" width="206" height="32" fill="var(--accent-soft)" />
  <line x1="258" y1="92" x2="258" y2="220" stroke="var(--chart-guide)" stroke-width="1.2" stroke-dasharray="4 3" />
  <line x1="52" y1="124" x2="258" y2="124" stroke="var(--chart-guide)" stroke-width="1.2" stroke-dasharray="4 3" />
  <circle cx="258" cy="92" r="5" fill="var(--chart-curve-1)" />
  <circle cx="192" cy="175" r="4" fill="var(--chart-curve-2)" />
  <text x="266" y="106" fill="currentColor" font-size="11" font-weight="700">E (MC = MR)</text>
  <text x="130" y="112" fill="currentColor" font-size="11" font-weight="600">Aşırı Kâr</text>
  <text x="198" y="186" fill="var(--chart-curve-2)" font-size="10" font-weight="600">Kapanma (min AVC)</text>
  <text x="250" y="238" fill="currentColor" font-size="11">Q*</text>
</svg>`;

/* ---------------- 3 TAM ÜNİTE ÖZETİ & ÖSYM TUZAK KARTLARI ---------------- */

export const SEED_SUMMARIES: Record<string, TopicSummary> = {
  'mikro-u6': {
    topicId: 'mikro-u6',
    mentalModels: [
      'Ordinal fayda yaklaşımında fayda ölçülemez, yalnızca sıralanır. Tüketici, bütçe doğrusunun izin verdiği en yüksek farksızlık eğrisine teğet noktada dengeye gelir.',
      'İkame etkisi her zaman fiyat değişimiyle ters yönlüdür (Slutsky ve Hicks ayrıştırması). Malın normal, düşük veya Giffen olmasını gelir etkisinin yönü ve büyüklüğü belirler.',
      'Cobb-Douglas fayda fonksiyonunda tüketici gelirinin sabit bir oranını her mala harcar; talep fonksiyonları diğer malın fiyatından bağımsızdır.',
    ],
    keyFormulas: [
      {
        label: 'Tüketici Dengesi Koşulu',
        latex: 'MRS_{X,Y} = \\frac{MU_X}{MU_Y} = \\frac{P_X}{P_Y}',
        note: 'İç çözüm için farksızlık eğrisi orijine dışbükey ve bütçe doğrusuna teğet olmalıdır.',
      },
      {
        label: 'Bütçe Doğrusu Eğimi',
        latex: 'M = P_X X + P_Y Y \\implies \\text{Eğim} = -\\frac{P_X}{P_Y}',
        note: 'Gelir (M) artarsa bütçe doğrusu paralel sağa kayar; eğim değişmez.',
      },
      {
        label: 'Cobb-Douglas Harcama Payı',
        latex: 'U(X,Y) = X^{\\alpha}Y^{\\beta} \\implies X^* = \\frac{\\alpha}{\\alpha+\\beta}\\cdot\\frac{M}{P_X}',
        note: 'X malına ayrılan bütçe payı her zaman $\\alpha / (\\alpha + \\beta)$ kadardır.',
      },
    ],
    comparisonTable: {
      headers: ['Mal Türü', 'İkame Etkisi (P↓)', 'Gelir Etkisi (P↓)', 'Toplam Etki ve Talep Eğrisi'],
      rows: [
        ['Normal Mal', 'Artar (+)', 'Artar (+)', 'Miktar artar · Negatif eğimli'],
        ['Düşük Mal (Giffen değil)', 'Artar (+)', 'Azalır (-), |İE| > |GE|', 'Miktar artar · Negatif eğimli'],
        ['Giffen Malı', 'Artar (+)', 'Azalır (-), |GE| > |İE|', 'Miktar azalır · Pozitif eğimli'],
      ],
    },
    osymTraps: [
      {
        title: 'Her Düşük Mal Giffen Değildir',
        detail:
          'KPSS seçeneklerinde "Düşük malların tamamında talep eğrisi pozitif eğimlidir" ifadesi klasik çeldiricidir. Yalnızca gelir etkisinin ikame etkisinden mutlak değerce büyük olduğu düşük mallar Giffen malıdır.',
      },
      {
        title: 'Tam İkame ve Tam Tamamlayıcıda Teğetlik Yoktur',
        detail:
          'Doğrusal (tam ikame) farksızlık eğrilerinde genellikle köşe çözümü oluşur. L-tipi (Leontief / tam tamamlayıcı) eğrilerde ise denge köşe noktasındadır ve $MRS$ tanımsızdır.',
      },
      {
        title: 'Tüm Fiyatlar ve Gelir Aynı Oranda Artarsa',
        detail:
          'Bütçe doğrusu yerinden oynamaz (sıfırıncı dereceden homojenlik / para aldanması yokluğu). Tüketici dengesi değişmez.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u1-1',
        prompt: 'Eğer $MRS_{X,Y} > P_X / P_Y$ ise tüketici faydasını artırmak için hangi maldan daha fazla almalıdır?',
        answer:
          'X malının tüketici gözündeki görece değeri piyasa fiyat oranından yüksektir; dolayısıyla tüketici X tüketimini artırıp Y tüketimini azaltmalıdır.',
      },
      {
        id: 'qc-u1-2',
        prompt: 'Fiyat-Tüketim Eğrisi (PCC) yatay eksene paralel (yatay doğru) ise X malının talebinin fiyat esnekliği kaçtır?',
        answer:
          'Y malına yapılan harcama sabit kaldığına göre X malına yapılan harcama da sabittir; bu durumda X malının fiyat esnekliği birim esnektir ($|e_d| = 1$).',
      },
    ],
    updatedAt: daysAgoIso(10),
  },
  'mikro-u3': {
    topicId: 'mikro-u3',
    mentalModels: [
      'Doğrusal bir talep eğrisi boyunca eğim sabittir ancak fiyat esnekliği yukarıdan aşağıya doğru $\\infty \\to 1 \\to 0$ şeklinde azalır.',
      'Toplam hasılat ($TR = P \\cdot Q$), talebin birim esnek ($|e_d| = 1$) olduğu orta noktada maksimuma ulaşır.',
      'Spesifik vergi yükünün büyük kısmı, piyasanın fiyat değişimine daha duyarsız (esnekliği daha düşük) olan tarafına yansır.',
    ],
    keyFormulas: [
      {
        label: 'Nokta Fiyat Esnekliği',
        latex: 'e_d = \\frac{dQ}{dP} \\cdot \\frac{P}{Q}',
        note: 'Negatif işaretlidir; sınıflandırma genellikle mutlak değer $|e_d|$ üzerinden yapılır.',
      },
      {
        label: 'Amoroso-Robinson (MR ve Esneklik İlişkisi)',
        latex: 'MR = P\\left(1 - \\frac{1}{|e_d|}\\right)',
        note: '$|e_d| > 1$ iken $MR > 0$, $|e_d| = 1$ iken $MR = 0$, $|e_d| < 1$ iken $MR < 0$.',
      },
      {
        label: 'Vergi Yansıma Oranı',
        latex: '\\frac{\\Delta P_{\\text{tüketici}}}{\\Delta P_{\\text{üretici}}} = \\frac{e_s}{|e_d|}',
        note: 'Talep tam inelastik ($e_d = 0$) ise verginin %100\'ünü tüketici öder.',
      },
    ],
    comparisonTable: {
      headers: ['Esneklik Aralığı', 'Fiyat Artarsa TR', 'Fiyat Azalırsa TR', 'Marjinal Hasılat (MR)'],
      rows: [
        ['Esnek ($|e_d| > 1$)', 'Azalır', 'Artar', 'Pozitif ($MR > 0$)'],
        ['Birim Esnek ($|e_d| = 1$)', 'Değişmez (Maks.)', 'Değişmez (Maks.)', 'Sıfır ($MR = 0$)'],
        ['İnelastik ($|e_d| < 1$)', 'Artar', 'Azalır', 'Negatif ($MR < 0$)'],
      ],
    },
    osymTraps: [
      {
        title: 'Eğim ile Esnekliği Karıştırmak',
        detail:
          'Doğrusal talep eğrisinde eğim her noktada sabit olmasına rağmen esneklik noktadan noktaya değişir. Sabit esnekliğe sahip talep eğrisi dikdörtgen hiperboldür ($P \\cdot Q = c$).',
      },
      {
        title: 'Çapraz Esneklik İşareti',
        detail:
          'Pozitif çapraz esneklik ($e_{xy} > 0$) ikame malları, negatif çapraz esneklik ($e_{xy} < 0$) tamamlayıcı malları gösterir. Gelir esnekliğindeki negatif işaret (düşük mal) ile karıştırılmamalıdır.',
      },
      {
        title: 'Cobweb (Örümcek Ağı) Yakınsama Şartı',
        detail:
          'Dengeye yakınsama (istikrarlı dalgalanma) için arz eğrisinin mutlak eğimi, talep eğrisinin mutlak eğiminden BÜYÜK (yani talep esnekliği arz esnekliğinden büyük) olmalıdır.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u2-1',
        prompt: 'Gelir esnekliği $e_I = 1.4$ olan bir mal hangi sınıfa girer?',
        answer: '$e_I > 1$ olduğundan normal ve lüks (üstün) maldır.',
      },
      {
        id: 'qc-u2-2',
        prompt: 'Arz eğrisi yatay eksene paralel ($e_s = \\infty$) iken konulan birim vergiyi kim öder?',
        answer: 'Verginin tamamı (%100) tüketicilere yansır; üreticinin net fiyatı değişmez.',
      },
    ],
    updatedAt: daysAgoIso(8),
  },
  'mikro-u10': {
    topicId: 'mikro-u10',
    mentalModels: [
      'Kısa dönemde en az bir girdi (genellikle sermaye) sabittir; üretim artışını Azalan Verimler Yasası şekillendirir.',
      'Marjinal Maliyet ($MC$), hem Ortalama Toplam Maliyet ($AC$) hem de Ortalama Değişken Maliyet ($AVC$) eğrilerini minimum noktalarından aşağıdan yukarıya keser.',
      'Tam rekabet firması fiyat alıcıdır ($P = MR = AR$). Kısa dönemde $P < \\min AVC$ olursa üretim durdurulur (kapanma noktası); uzun dönemde serbest giriş-çıkış aşırı kârı sıfırlar ($P = \\min LAC$).',
    ],
    keyFormulas: [
      {
        label: 'Kısa Dönem Kâr Maksimizasyonu',
        latex: 'P = MR = MC \\quad \\text{ve} \\quad \\frac{dMC}{dQ} > 0',
        note: 'İkinci derece koşul: $MC$ eğrisi $MR$ doğrusunu aşağıdan yukarıya (artarken) kesmelidir.',
      },
      {
        label: 'Kapanma ve Başabaş Noktaları',
        latex: 'P_{\\text{kapanma}} = \\min AVC, \\qquad P_{\\text{başabaş}} = \\min AC',
        note: '$\\min AVC < P < \\min AC$ aralığında firma zarar etse de sabit maliyetlerin bir kısmını karşıladığı için üretimi sürdürür.',
      },
      {
        label: 'Üretim-Maliyet Dualitesi',
        latex: 'MC = \\frac{w}{MP_L}, \\qquad AVC = \\frac{w}{AP_L}',
        note: '$MP_L$ maksimum iken $MC$ minimum; $AP_L$ maksimum iken $AVC$ minimum olur.',
      },
    ],
    comparisonTable: {
      headers: ['Üretim Bölgesi', 'MP_L ve AP_L İlişkisi', 'Çıktı Esnekliği', 'İktisadi Karar'],
      rows: [
        ['1. Bölge', '$MP_L > AP_L$, $AP_L$ artıyor', '$E_L > 1$', 'Rasyonel değil (girdi yetersiz)'],
        ['2. Bölge', '$0 \\le MP_L \\le AP_L$', '$0 \\le E_L \\le 1$', 'Rasyonel üretim bölgesi'],
        ['3. Bölge', '$MP_L < 0$, $TP_L$ azalıyor', '$E_L < 0$', 'Rasyonel değil (aşırı girdi)'],
      ],
    },
    osymTraps: [
      {
        title: 'Zarar Eden Firma Hemen Kapanır mı?',
        detail:
          'Hayır! Fiyat ortalama toplam maliyetin ($AC$) altında ama ortalama değişken maliyetin ($AVC$) üzerindeyse firma üretmeye devam ederek zararını sabit maliyetlerin altına çeker.',
      },
      {
        title: 'Kısa Dönem Arz Eğrisinin Başlangıç Noktası',
        detail:
          'Tam rekabetçi firmanın kısa dönem arz eğrisi, $MC$ eğrisinin $\\min AC$ değil, $\\min AVC$ (kapanma noktası) üzerindeki kısmıdır.',
      },
      {
        title: 'Sabit Maliyet Değişimi MC\'yi Etkilemez',
        detail:
          'Sabit maliyet ($TFC$) değiştiğinde $AC$ kayar ancak $MC$ ve $AVC$ değişmez; dolayısıyla kısa dönem kâr maksimize eden üretim miktarı $Q^*$ sabit kalır.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u3-1',
        prompt: 'Uzun dönem tam rekabet dengesinde firmanın iktisadi kârı kaçtır?',
        answer: 'Sıfırdır (normal kâr elde edilir); $P = MR = SMC = LMC = \\min SAC = \\min LAC$.',
      },
      {
        id: 'qc-u3-2',
        prompt: 'Marjinal ürün ($MP_L$) ortalama ürüne ($AP_L$) eşit olduğunda $AP_L$ hangi noktadadır?',
        answer: '$AP_L$ maksimum noktasındadır ve bu noktada 1. üretim bölgesi bitip 2. rasyonel bölge başlar.',
      },
    ],
    updatedAt: daysAgoIso(6),
  },
  'mikro-u6-k7': {
    topicId: 'mikro-u6-k7',
    mentalModels: [
      'Farksızlık eğrileri orijine dışbükeydir ve kesişemez; her eğri sabit bir fayda düzeyini temsil eder.',
      'Tüketici dengesi, bütçe doğrusu eğimi ($-P_X/P_Y$) ile farksızlık eğrisi eğiminin ($-MRS_{X,Y}$) eşitlendiği teğetlik noktasında kurulur.',
      'Tüm fiyatlar ve gelir aynı oranda artarsa bütçe doğrusu ve denge sepeti değişmez (para aldanması yokluğu).',
    ],
    keyFormulas: [
      {
        label: 'Denge ve Teğetlik Koşulu',
        latex: 'MRS_{X,Y} = \\frac{MU_X}{MU_Y} = \\frac{P_X}{P_Y}',
        note: 'İç çözümde her 1 TL\'nin sağladığı marjinal fayda tüm mallarda eşittir.',
      },
      {
        label: 'Cobb-Douglas Talep Fonksiyonu',
        latex: 'X^* = \\frac{\\alpha}{\\alpha+\\beta}\\cdot\\frac{M}{P_X}, \\quad Y^* = \\frac{\\beta}{\\alpha+\\beta}\\cdot\\frac{M}{P_Y}',
        note: 'Harcama payları sabit olduğundan fiyat çapraz etkisi sıfırdır.',
      },
    ],
    comparisonTable: {
      headers: ['Tercih Tipi', 'Farksızlık Eğrisi', 'İkame Esnekliği ($\\sigma$)', 'Denge Özelliği'],
      rows: [
        ['Cobb-Douglas', 'Düzgün dışbükey', '$\\sigma = 1$', 'İç çözüm (teğetlik)'],
        ['Tam İkame', 'Negatif eğimli doğru', '$\\sigma = \\infty$', 'Genellikle köşe çözümü'],
        ['Tam Tamamlayıcı (Leontief)', 'L biçimli dik açılı', '$\\sigma = 0$', 'Köşe noktasında sabit oran'],
      ],
    },
    osymTraps: [
      {
        title: 'Tam Tamamlayıcıda MRS',
        detail: 'L-tipi farksızlık eğrilerinin köşe noktasında eğim tanımsızdır; denge $aX = bY$ ve bütçe kısıtının ortak çözümüyle bulunur.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u1-k1-1',
        prompt: 'Gelir ve tüm fiyatlar %25 artarsa bütçe doğrusu nasıl değişir?',
        answer: 'Hiç değişmez; sıfırıncı dereceden homojenlik nedeniyle reel bütçe kümesi aynı kalır.',
      },
    ],
    updatedAt: daysAgoIso(10),
  },
  'mikro-u7-k3': {
    topicId: 'mikro-u7-k3',
    mentalModels: [
      'Fiyat değişiminin toplam etkisi = İkame Etkisi (İE) + Gelir Etkisi (GE).',
      'İkame etkisi her zaman fiyatla ters yönlüdür; malın normal, düşük veya Giffen olmasını gelir etkisi belirler.',
    ],
    keyFormulas: [
      {
        label: 'Slutsky Denklemi',
        latex: '\\frac{\\partial X}{\\partial P_X} = \\left.\\frac{\\partial X}{\\partial P_X}\\right|_{\\text{İE}} - X\\frac{\\partial X}{\\partial M}',
        note: 'Hicks sabit faydayı, Slutsky sabit reel satın alma gücünü koruyarak ayrıştırma yapar.',
      },
    ],
    comparisonTable: {
      headers: ['Mal Türü', 'İkame Etkisi (P↓)', 'Gelir Etkisi (P↓)', 'Toplam Etki'],
      rows: [
        ['Normal Mal', 'Artar (+)', 'Artar (+)', 'Artar (+)'],
        ['Düşük Mal (Giffen değil)', 'Artar (+)', 'Azalır (-), |İE| > |GE|', 'Artar (+)'],
        ['Giffen Malı', 'Artar (+)', 'Azalır (-), |GE| > |İE|', 'Azalır (-)'],
      ],
    },
    osymTraps: [
      {
        title: 'Giffen vs. Düşük Mal Ayrımı',
        detail: 'Her Giffen malı düşük maldır ancak her düşük mal Giffen değildir; Giffen için $|GE| > |İE|$ şarttır.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u1-k2-1',
        prompt: 'Fiyat düştüğünde gelir etkisi miktarı azaltıyor ama toplam miktar artıyorsa mal nedir?',
        answer: 'Giffen olmayan düşük maldır ($|İE| > |GE|$).',
      },
    ],
    updatedAt: daysAgoIso(10),
  },
  'mikro-u3-k7': {
    topicId: 'mikro-u3-k7',
    mentalModels: [
      'Doğrusal talep eğrisinde eğim sabit, esneklik ise orta noktada $|e_d|=1$ olacak biçimde $\\infty \\to 0$ arasında değişir.',
      'Toplam hasılat ($TR$) yalnızca $|e_d|=1$ ve $MR=0$ noktasında maksimum olur.',
    ],
    keyFormulas: [
      {
        label: 'Amoroso-Robinson İlişkisi',
        latex: 'MR = P\\left(1 - \\frac{1}{|e_d|}\\right)',
        note: 'Esnek bölgede fiyat indirimi hasılatı artırır, inelastik bölgede azaltır.',
      },
      {
        label: 'Çapraz ve Gelir Esnekliği',
        latex: 'e_{BA} = \\frac{\\%\\Delta Q_B}{\\%\\Delta P_A}, \\qquad e_I = \\frac{\\%\\Delta Q}{\\%\\Delta M}',
        note: '$e_{BA} < 0$ tamamlayıcı, $e_{BA} > 0$ ikame; $e_I > 1$ lüks maldır.',
      },
    ],
    comparisonTable: {
      headers: ['Esneklik Türü', 'Pozitif İşaret', 'Negatif İşaret', 'Sıfır'],
      rows: [
        ['Çapraz ($e_{xy}$)', 'İkame mallar', 'Tamamlayıcı mallar', 'Bağımsız mallar'],
        ['Gelir ($e_I$)', 'Normal ($0<e_I<1$ zorunlu, $e_I>1$ lüks)', 'Düşük mal', 'Gelire duyarsız'],
      ],
    },
    osymTraps: [
      {
        title: 'Doğrusal Talepte MR Eğimi',
        detail: 'Ters talep $P = a - bQ$ ise marjinal hasılat $MR = a - 2bQ$ olup eğimi talep eğrisinin tam 2 katıdır.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u2-k1-1',
        prompt: '$P = 120 - 2Q$ talebinde $TR$ hangi fiyatta maksimum olur?',
        answer: 'Orta noktada $P = 60$, $Q = 30$ ve $|e_d| = 1$ iken maksimumdur.',
      },
    ],
    updatedAt: daysAgoIso(8),
  },
  'mikro-u5-k7': {
    topicId: 'mikro-u5-k7',
    mentalModels: [
      'Spesifik vergi yükü esnekliği daha düşük (fiyata daha duyarsız) olan piyasa tarafında yoğunlaşır.',
      'Cobweb (Örümcek Ağı) modelinde dengeye yakınsama için arz eğrisi talep eğrisinden daha dik olmalıdır.',
    ],
    keyFormulas: [
      {
        label: 'Tüketici Vergi Yükü Payı',
        latex: '\\Delta P_{\\text{tüketici}} = t \\cdot \\frac{e_s}{e_s + |e_d|}',
        note: 'Arz ne kadar esnekse tüketiciye yansıyan pay o kadar büyür.',
      },
    ],
    comparisonTable: {
      headers: ['Cobweb Koşulu', 'Eğim İlişkisi', 'Esneklik İlişkisi', 'Dinamik Sonuç'],
      rows: [
        ['Yakınsak (İstikrarlı)', '$|\\text{Arz Eğimi}| > |\\text{Talep Eğimi}|$', '$|e_d| > e_s$', 'Dengeye döner'],
        ['Iraksak (İstikrarsız)', '$|\\text{Arz Eğimi}| < |\\text{Talep Eğimi}|$', '$|e_d| < e_s$', 'Dalgalanma büyür'],
        ['Sürekli Dalgalanma', '$|\\text{Arz Eğimi}| = |\\text{Talep Eğimi}|$', '$|e_d| = e_s$', 'Sabit genlikli döngü'],
      ],
    },
    osymTraps: [
      {
        title: 'Yasal Mükellef vs. Ekonomik Yansıma',
        detail: 'Verginin kanunen satıcıdan veya alıcıdan tahsil edilmesi ekonomik paylaşımı değiştirmez; belirleyici olan yalnızca $e_s$ ve $|e_d|$ oranıdır.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u2-k2-1',
        prompt: '$|e_d| = 0.5$ ve $e_s = 1.5$ iken 10 TL verginin ne kadarı tüketiciye yansır?',
        answer: '$10 \\times 1.5 / (1.5 + 0.5) = 7.5$ TL tüketiciye yansır.',
      },
    ],
    updatedAt: daysAgoIso(8),
  },
  'mikro-u8-k3': {
    topicId: 'mikro-u8-k3',
    mentalModels: [
      'Kısa dönemde en az bir girdi sabittir ve artan değişken girdi kullanımında Azalan Verimler Yasası işler.',
      'Rasyonel üretim yalnızca 2. bölgede ($AP_L = \\max$ ile $TP_L = \\max$ arasında) gerçekleşir.',
    ],
    keyFormulas: [
      {
        label: 'Ürün Eğrileri Kritik İlişkisi',
        latex: 'MP_L = AP_L \\implies AP_L = \\max, \\qquad MP_L = 0 \\implies TP_L = \\max',
        note: '1. bölge $AP_L$ maksimumunda biter, 3. bölge $MP_L < 0$ olunca başlar.',
      },
    ],
    comparisonTable: {
      headers: ['Üretim Bölgesi', 'MP_L / AP_L', 'Çıktı Esnekliği', 'Rasyonellik'],
      rows: [
        ['1. Bölge', '$MP_L > AP_L$', '$E_L > 1$', 'Rasyonel değil'],
        ['2. Bölge', '$0 \\le MP_L \\le AP_L$', '$0 \\le E_L \\le 1$', 'Rasyonel üretim bölgesi'],
        ['3. Bölge', '$MP_L < 0$', '$E_L < 0$', 'Rasyonel değil'],
      ],
    },
    osymTraps: [
      {
        title: 'Azalan Verimler Yasası Ne Zaman Başlar?',
        detail: 'Azalan marjinal verimler $TP_L$ azaldığında değil, çok daha erken — $MP_L$ maksimuma ulaşıp düşmeye başladığında başlar.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u3-k1-1',
        prompt: '2. rasyonel üretim bölgesi hangi iki nokta arasındadır?',
        answer: '$AP_L = \\max$ ($MP_L = AP_L$) ile $TP_L = \\max$ ($MP_L = 0$) arasındadır.',
      },
    ],
    updatedAt: daysAgoIso(6),
  },
  'mikro-u10-k4': {
    topicId: 'mikro-u10-k4',
    mentalModels: [
      'Marjinal Maliyet ($MC$), hem $AC$ hem de $AVC$ eğrilerini minimum noktalarından keser.',
      'Tam rekabetçi firma kısa dönemde $P < \\min AVC$ ise kapanır; $\\min AVC < P < \\min AC$ aralığında zararı minimize etmek için üretime devam eder.',
    ],
    keyFormulas: [
      {
        label: 'Kapanma ve Başabaş Koşulları',
        latex: 'P_{\\text{kapanma}} = \\min AVC, \\qquad P_{\\text{başabaş}} = \\min AC',
        note: 'Kısa dönem firma arz eğrisi $MC$\'nin $\\min AVC$ üzerindeki kısmıdır.',
      },
    ],
    comparisonTable: {
      headers: ['Fiyat Aralığı', 'Kısa Dönem Kararı', 'Kâr / Zarar Durumu'],
      rows: [
        ['$P > \\min AC$', '$P=MC$ noktasında üret', 'Aşırı (iktisadi) kâr'],
        ['$P = \\min AC$', '$P=MC$ noktasında üret', 'Normal kâr (başabaş)'],
        ['$\\min AVC < P < \\min AC$', '$P=MC$ noktasında üretmeye devam', 'Zarar $< TFC$ (zarar min.)'],
        ['$P < \\min AVC$', 'Üretimi durdur ($Q=0$)', 'Zarar $= TFC$ (kapanma)'],
      ],
    },
    osymTraps: [
      {
        title: 'Sabit Maliyet ve Kapanma Noktası',
        detail: 'Kapanma fiyatı ($\\min AVC$) sabit maliyetten ($TFC$) tamamen bağımsızdır; $TVC/Q$ türevinden bulunur.',
      },
    ],
    quickChecks: [
      {
        id: 'qc-u3-k2-1',
        prompt: '$TC = Q^3 - 6Q^2 + 30Q + 50$ için kapanma fiyatı kaç TL\'dir?',
        answer: '$AVC = Q^2 - 6Q + 30 \\implies Q=3$ noktasında $\\min AVC = 21$ TL.',
      },
    ],
    updatedAt: daysAgoIso(6),
  },
};

export const SEED_SUBTOPICS: SubtopicDefinition[] = MIKRO_CURRICULUM_SUBTOPICS;

/* ---------------- 12 GERÇEKÇİ ÖSYM TARZI KPSS MİKRO İKTİSAT SORUSU ---------------- */

export const SEED_QUESTIONS: Question[] = [
  {
    id: 'mikro-0001',
    subjectId: 'mikro',
    topicId: 'mikro-u6',
    subtopicId: 'mikro-u6-k6',
    examTags: ['kpss-a', 'sayistay', 'kaymakamlik'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Yukarıdaki bütçe doğrusu ve farksızlık eğrisi grafiğine göre, başlangıçta $E$ noktasında dengede olan bir tüketicinin geliri ($M$) ile her iki malın fiyatı ($P_X, P_Y$) aynı anda %25 oranında artarsa yeni denge durumu için aşağıdakilerden hangisi doğrudur?',
    svgChart: SVG_CONSUMER_EQUILIBRIUM,
    options: {
      A: 'Bütçe doğrusu paralel sağa kayar ve tüketici $U_2$ eğrisinin üzerine çıkar.',
      B: 'Bütçe doğrusunun eğimi artar ve yalnızca $X$ malı tüketimi azalır.',
      C: 'Bütçe doğrusu ve denge noktası $E$ hiç değişmez; tüketim sepeti $(X^*, Y^*)$ sabit kalır.',
      D: 'Tüketici daha düşük fayda düzeyi olan $U_1$ eğrisine geriler.',
      E: 'Marjinal ikame oranı ($MRS_{X,Y}$) %25 oranında yükselir.',
    },
    correctOption: 'C',
    hint: 'Bütçe kısıtının $M / P_X$ ve $M / P_Y$ eksen kesim noktalarının her ikisini de $1.25$ ile çarpıp sadeleştirin.',
    solution:
      'Bütçe kısıtı $P_X X + P_Y Y = M$ şeklindedir. Tüm fiyatlar ve gelir aynı oranda ($t = 1.25$) arttığında yeni bütçe denklemi $1.25 P_X X + 1.25 P_Y Y = 1.25 M$ olur. İki taraf $1.25$ ile bölündüğünde bütçe kısıtı başlangıçtaki hâline özdeş kalır. Talebin fiyatlar ve gelire göre sıfırıncı dereceden homojen olması nedeniyle denge noktası $E$ ve $(X^*, Y^*)$ sepeti değişmez.',
    distractorAnalysis: {
      A: 'Sadece nominal gelir artışı değil, fiyatlar da aynı oranda arttığı için reel gelir değişmez.',
      B: 'Göreli fiyat oranı $P_X / P_Y$ sabit kaldığından bütçe doğrusunun eğimi değişmez.',
      D: 'Reel satın alma gücü düşmemiştir; dolayısıyla daha düşük bir farksızlık eğrisine inilmez.',
      E: 'Denge noktası değişmediği için $MRS_{X,Y} = P_X / P_Y$ oranı da sabit kalır.',
    },
    initialDifficulty: 'medium',
    cognitiveLevel: 'analysis',
    createdAt: daysAgoIso(30),
    updatedAt: daysAgoIso(12),
  },
  {
    id: 'mikro-0002',
    subjectId: 'mikro',
    topicId: 'mikro-u6',
    subtopicId: 'mikro-u6-k7',
    examTags: ['kpss-a', 'sayistay'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Fayda fonksiyonu $U(X,Y) = X^{0.4} Y^{0.6}$ olan bir tüketicinin aylık geliri $M = 1000$ TL, $X$ malının fiyatı $P_X = 20$ TL ve $Y$ malının fiyatı $P_Y = 30$ TL\'dir. Tüketicinin faydasını maksimize eden $(X^*, Y^*)$ tüketim demeti aşağıdakilerden hangisidir?',
    options: {
      A: 'X = 10, Y = 26',
      B: 'X = 20, Y = 20',
      C: 'X = 25, Y = 16',
      D: 'X = 30, Y = 13',
      E: 'X = 15, Y = 25',
    },
    correctOption: 'B',
    hint: 'Cobb-Douglas fayda fonksiyonunda $\\alpha = 0.4$ ve $\\beta = 0.6$ iken gelir payları doğrudan $\\alpha / (\\alpha + \\beta)$ ve $\\beta / (\\alpha + \\beta)$ oranındadır.',
    solution:
      'Cobb-Douglas fayda fonksiyonunda $\\alpha + \\beta = 0.4 + 0.6 = 1$ olduğundan tüketici gelirinin %40\'ını $X$ malına, %60\'ını $Y$ malına ayırır:\n$$X^* = \\frac{0.4 \\times 1000}{20} = \\frac{400}{20} = 20$$\n$$Y^* = \\frac{0.6 \\times 1000}{30} = \\frac{600}{30} = 20$$\nBütçe kontrolü: $20(20) + 30(20) = 400 + 600 = 1000$ TL.',
    distractorAnalysis: {
      A: 'Harcama toplamı $200 + 780 = 980$ TL olup bütçe kısıtı tam kullanılmamıştır.',
      C: 'Üsler ters uygulanırsa hatalı sonuç elde edilir; $X$ payı %40, $Y$ payı %60 olmalıdır.',
      D: 'Bütçe kısıtını ($600 + 390 = 990$) sağlamaz ve $MRS = P_X/P_Y$ eşitliğini bozar.',
      E: 'Harcama toplamı $300 + 750 = 1050$ TL olup gelir kısıtını aşar.',
    },
    initialDifficulty: 'hard',
    cognitiveLevel: 'application',
    createdAt: daysAgoIso(29),
    updatedAt: daysAgoIso(11),
  },
  {
    id: 'mikro-0003',
    subjectId: 'mikro',
    topicId: 'mikro-u7',
    subtopicId: 'mikro-u7-k3',
    examTags: ['kpss-a', 'kaymakamlik'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Bir malın fiyatı düştüğünde ikame etkisi talep edilen miktarı artırırken, gelir etkisi talep edilen miktarı azaltmakta; ancak net (toplam) etki sonucunda talep edilen miktar yine de artmaktadır. Bu mal aşağıdakilerden hangisidir?',
    options: {
      A: 'Normal ve lüks mal',
      B: 'Giffen malı',
      C: 'Giffen olmayan düşük mal',
      D: 'Tam tamamlayıcı mal',
      E: 'Veblen (gösteriş) malı',
    },
    correctOption: 'C',
    hint: 'Gelir etkisi fiyat düşüşünde miktarı azaltıyorsa mal düşük maldır; ancak toplam etki pozitif kaldığı için hangi etkinin daha baskın olduğuna dikkat edin.',
    solution:
      'Fiyat düştüğünde reel gelir artar. Reel gelir artarken malın talebi azalıyorsa (gelir etkisi negatifse) bu mal kesinlikle **düşük maldır**. İkame etkisi her zaman fiyatla ters yönlü (burada artırıcı) çalışır. Soruda $|\\text{İkame Etkisi}| > |\\text{Gelir Etkisi}|$ olduğu için toplam etki talep miktarını artırmıştır; bu özellik Giffen olmayan düşük malları tanımlar.',
    distractorAnalysis: {
      A: 'Normal mallarda gelir etkisi de fiyat düşüşünde miktarı artırır.',
      B: 'Giffen malında negatif gelir etkisi ikame etkisinden büyük olduğu için toplamda miktar azalır.',
      D: 'Tam tamamlayıcı mallarda ikame etkisi sıfırdır.',
      E: 'Veblen malı prestij kaynaklı talep artışını ifade eder, klasik Slutsky düşük mal ayrımıyla tanımlanmaz.',
    },
    initialDifficulty: 'medium',
    cognitiveLevel: 'comprehension',
    createdAt: daysAgoIso(28),
    updatedAt: daysAgoIso(10),
  },
  {
    id: 'mikro-0004',
    subjectId: 'mikro',
    topicId: 'mikro-u6',
    subtopicId: 'mikro-u6-k5',
    examTags: ['kpss-a', 'sayistay', 'kaymakamlik'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Tüketici için $X$ ve $Y$ malları sabit oranlı tam tamamlayıcı (Leontief) mallar ise farksızlık eğrilerinin geometrik biçimi ve ikame esnekliği ($\\sigma$) hakkında aşağıdakilerden hangisi doğrudur?',
    options: {
      A: 'Negatif eğimli doğrular şeklindedir ve $\\sigma = \\infty$.',
      B: 'Orijine göre içbükeydir ve $\\sigma = 1$.',
      C: 'L biçiminde dik açılıdır ve $\\sigma = 0$.',
      D: 'Orijine dışbükey düzgün eğrilerdir ve $\\sigma = 1$.',
      E: 'Yatay eksene paralel doğrulardır ve $\\sigma = -1$.',
    },
    correctOption: 'C',
    hint: 'Sağ ayakkabı ve sol ayakkabı örneğini düşünün: birini diğeriyle ikame etmek mümkün müdür?',
    solution:
      'Tam tamamlayıcı mallar (ör. $U = \\min(aX, bY)$) yalnızca belirli bir sabit oranda birlikte tüketildiğinde fayda sağlar. Bir malın fazlası diğer mal olmadan ek fayda yaratmaz. Bu nedenle farksızlık eğrileri dik açılı (L biçimli) olup mallar arası ikame esnekliği $\\sigma = 0$ değerini alır.',
    distractorAnalysis: {
      A: 'Bu özellik tam ikame (doğrusal) mallara aittir.',
      B: 'İçbükey farksızlık eğrileri azalan değil artan MRS anlamına gelir.',
      D: 'Bu özellik Cobb-Douglas tipi tercihlere aittir.',
      E: 'Yatay doğrular $X$ malının nötr mal olduğu durumu gösterir.',
    },
    initialDifficulty: 'easy',
    cognitiveLevel: 'knowledge',
    createdAt: daysAgoIso(27),
    updatedAt: daysAgoIso(9),
  },
  {
    id: 'mikro-0005',
    subjectId: 'mikro',
    topicId: 'mikro-u3',
    subtopicId: 'mikro-u3-k7',
    examTags: ['kpss-a', 'sayistay', 'kaymakamlik'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Bir malın ters talep fonksiyonu $P = 120 - 2Q$ olarak verilmiştir. Bu piyasada toplam hasılatı ($TR$) maksimize eden fiyat ($P$) ve miktar ($Q$) ikilisi ile bu noktadaki nokta fiyat esnekliği ($|e_d|$) aşağıdakilerden hangisidir?',
    options: {
      A: 'P = 60, Q = 30 ve |e_d| = 1',
      B: 'P = 80, Q = 20 ve |e_d| = 2',
      C: 'P = 40, Q = 40 ve |e_d| = 0.5',
      D: 'P = 60, Q = 60 ve |e_d| = 1',
      E: 'P = 120, Q = 0 ve |e_d| = ∞',
    },
    correctOption: 'A',
    hint: 'Toplam hasılat $TR = P \\cdot Q = 120Q - 2Q^2$ fonksiyonunun türevini ($MR$) sıfıra eşitleyin.',
    solution:
      'Toplam hasılat: $TR = (120 - 2Q)Q = 120Q - 2Q^2$.\nMarjinal hasılat: $MR = \\frac{dTR}{dQ} = 120 - 4Q = 0 \\implies Q = 30$.\nFiyat: $P = 120 - 2(30) = 60$.\nDoğrusal talep eğrisinde $TR$ tam orta noktada maksimize olur ve Amoroso-Robinson eşitliğinden $MR = 0 \\iff |e_d| = 1$ elde edilir.',
    distractorAnalysis: {
      B: 'Bu noktada talep esnektir ($|e_d|=2$), fiyat düşürülerek $TR$ daha da artırılabilir.',
      C: 'Bu noktada talep inelastiktir ($|e_d|=0.5$), $MR < 0$ olduğundan $TR$ düşüştedir.',
      D: '$Q=60$ iken $P = 120 - 120 = 0$ olur, $P=60$ olamaz.',
      E: '$Q=0$ iken toplam hasılat sıfırdır.',
    },
    initialDifficulty: 'hard',
    cognitiveLevel: 'application',
    createdAt: daysAgoIso(26),
    updatedAt: daysAgoIso(8),
  },
  {
    id: 'mikro-0006',
    subjectId: 'mikro',
    topicId: 'mikro-u3',
    subtopicId: 'mikro-u3-k8',
    examTags: ['kpss-a', 'kaymakamlik'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Bir tüketici grubunda $A$ malının fiyatındaki %10\'luk artış, $B$ malının talep edilen miktarını %6 azaltmakta; tüketicinin gelirindeki %10\'luk artış ise $B$ malının talebini %15 artırmaktadır. Buna göre $A$ ve $B$ malları ile $B$ malının niteliği aşağıdakilerden hangisidir?',
    options: {
      A: 'A ve B ikame maldır; B zorunlu maldır.',
      B: 'A ve B tamamlayıcı maldır; B lüks maldır.',
      C: 'A ve B tamamlayıcı maldır; B düşük maldır.',
      D: 'A ve B bağımsız mallardır; B lüks maldır.',
      E: 'A ve B ikame maldır; B lüks maldır.',
    },
    correctOption: 'B',
    hint: 'Çapraz esneklik $e_{BA} = \\%\\Delta Q_B / \\%\\Delta P_A$ ve gelir esnekliği $e_I = \\%\\Delta Q_B / \\%\\Delta M$ oranlarını hesaplayın.',
    solution:
      'Çapraz fiyat esnekliği: $e_{BA} = \\frac{-6\\%}{+10\\%} = -0.6 < 0$. Negatif çapraz esneklik $A$ ve $B$ mallarının **tamamlayıcı** olduğunu gösterir.\nGelir esnekliği: $e_I = \\frac{+15\\%}{+10\\%} = +1.5 > 1$. Birden büyük gelir esnekliği $B$ malının **normal ve lüks mal** olduğunu kanıtlar.',
    distractorAnalysis: {
      A: 'İkame mallarda çapraz esneklik pozitif, zorunlu mallarda gelir esnekliği $0 < e_I < 1$ aralığındadır.',
      C: 'Düşük malda gelir esnekliği negatiftir; burada $+1.5$ çıkmıştır.',
      D: 'Bağımsız mallarda çapraz esneklik sıfırdır.',
      E: 'Fiyat artışı diğer malın talebini düşürdüğü için ikame değil tamamlayıcıdır.',
    },
    initialDifficulty: 'medium',
    cognitiveLevel: 'application',
    createdAt: daysAgoIso(25),
    updatedAt: daysAgoIso(7),
  },
  {
    id: 'mikro-0007',
    subjectId: 'mikro',
    topicId: 'mikro-u5',
    subtopicId: 'mikro-u5-k7',
    examTags: ['kpss-a', 'sayistay'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Rekabetçi bir piyasada devlet satıcılara birim başına 10 TL spesifik vergi koymuştur. Piyasada talebin fiyat esnekliği $|e_d| = 0.5$ ve arzın fiyat esnekliği $e_s = 1.5$ ise bu verginin kaç TL\'si tüketicilere yansır?',
    options: {
      A: '2.5 TL',
      B: '5.0 TL',
      C: '6.0 TL',
      D: '7.5 TL',
      E: '10.0 TL',
    },
    correctOption: 'D',
    hint: 'Tüketici payı formülü: $\\frac{e_s}{e_s + |e_d|} \\times t$. Esnekliği düşük olan taraf verginin çoğunu öder.',
    solution:
      'Tüketicinin vergi yükü payı:\n$$\\text{Tüketici Yükü} = t \\cdot \\frac{e_s}{e_s + |e_d|} = 10 \\cdot \\frac{1.5}{1.5 + 0.5} = 10 \\cdot \\frac{1.5}{2.0} = 7.5 \\text{ TL}$$\nKalan 2.5 TL ise üretici tarafından üstlenilir.',
    distractorAnalysis: {
      A: '2.5 TL üreticiye yansıyan vergi tutarıdır; soru tüketici payını sormaktadır.',
      B: 'Eşit paylaşım ancak $|e_d| = e_s$ olduğunda gerçekleşir.',
      C: 'Esneklik oranları yanlış toplanmıştır.',
      E: 'Verginin tamamının tüketiciye yansıması için talep tam inelastik ($e_d=0$) veya arz tam esnek ($e_s=\\infty$) olmalıdır.',
    },
    initialDifficulty: 'medium',
    cognitiveLevel: 'application',
    createdAt: daysAgoIso(24),
    updatedAt: daysAgoIso(7),
  },
  {
    id: 'mikro-0008',
    subjectId: 'mikro',
    topicId: 'mikro-u5',
    subtopicId: 'mikro-u5-k4',
    examTags: ['kpss-a'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Örümcek Ağı (Cobweb) Teoremi çerçevesinde, tarımsal bir piyasada oluşan başlangıç dengesizliğinin zaman içinde giderek küçülen dalgalanmalarla yeni dengeye yakınsaması için aşağıdaki koşullardan hangisi sağlanmalıdır?',
    options: {
      A: 'Arz eğrisinin eğimi, talep eğrisinin mutlak eğiminden küçük olmalıdır.',
      B: 'Arz eğrisinin mutlak eğimi, talep eğrisinin mutlak eğiminden büyük olmalıdır.',
      C: 'Arz ve talep eğrilerinin mutlak eğimleri birbirine eşit olmalıdır.',
      D: 'Talebin gelir esnekliği sıfırdan küçük olmalıdır.',
      E: 'Arz esnekliği daima sonsuz olmalıdır.',
    },
    correctOption: 'B',
    hint: 'Grafikte arz eğrisi daha dik (fiyata daha az duyarlı) olduğunda dalgalanmalar içeri doğru daralır.',
    solution:
      'Cobweb modelinde üreticiler bir önceki dönemin fiyatına göre bugünkü arzı belirler ($Q_t^s = f(P_{t-1})$). Dalgalanmaların sönümlenerek dengeye yakınsaması için arz eğrisinin talep eğrisinden daha dik olması, yani $|\\text{Arz Eğimi}| > |\\text{Talep Eğimi}|$ (diğer bir ifadeyle $|e_d| > e_s$) koşulu gereklidir.',
    distractorAnalysis: {
      A: 'Bu durumda dalgalanmalar giderek büyür (ıraksak / istikrarsız örümcek ağı).',
      C: 'Eğimler eşitse piyasa sabit genlikli sürekli dalgalanma içinde kalır.',
      D: 'Cobweb istikrar koşulu gelir esnekliğine değil fiyat tepki eğimlerine bağlıdır.',
      E: 'Sonsuz arz esnekliği yakınsama sağlamaz.',
    },
    initialDifficulty: 'medium',
    cognitiveLevel: 'comprehension',
    createdAt: daysAgoIso(22),
    updatedAt: daysAgoIso(6),
  },
  {
    id: 'mikro-0009',
    subjectId: 'mikro',
    topicId: 'mikro-u10',
    subtopicId: 'mikro-u10-k4',
    examTags: ['kpss-a', 'sayistay', 'kaymakamlik'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Yukarıdaki tam rekabetçi firmanın kısa dönem maliyet ve hasılat grafiğine göre, piyasa fiyatı $P$ zamanla düşerek $\\min AC$ ile $\\min AVC$ aralığına indiğinde firmanın rasyonel kısa dönem kararı ne olmalıdır?',
    svgChart: SVG_PERFECT_COMPETITION,
    options: {
      A: 'Zarar ettiği için üretimi derhâl sıfırlayıp piyasadan çıkmalıdır.',
      B: 'Değişken maliyetlerini karşılayıp sabit maliyetlerinin bir kısmını finanse edebildiği için $MC = MR$ noktasında üretime devam etmelidir.',
      C: 'Fiyatı kendi başına artırarak $P = \\min AC$ düzeyine çekmelidir.',
      D: 'Aşırı kâr elde etmeye devam ettiği için kapasitesini iki katına çıkarmalıdır.',
      E: 'Ortalama toplam maliyetin maksimum olduğu noktada üretim yapmalıdır.',
    },
    correctOption: 'B',
    hint: 'Üretimi durdurursa firma toplam sabit maliyeti ($TFC$) kadar zarar eder; üretim yaparsa zararı $TFC$\'den az mı olur?',
    solution:
      '$\\min AVC < P < \\min AC$ aralığında firma birim başına zarar etse de elde ettiği hasılat tüm değişken maliyetleri ($TVC$) karşılar ve üstüne sabit maliyetlerin ($TFC$) bir kısmını kapatır. Üretimi durdursaydı tüm $TFC$ kadar zarar edecekti. Bu nedenle zarar minimizasyonu ilkesi gereği kısa dönemde $P = MC$ düzeyinde üretime devam eder.',
    distractorAnalysis: {
      A: 'Üretimi durdurma (kapanma) kararı ancak $P < \\min AVC$ olduğunda alınır.',
      C: 'Tam rekabetçi firma fiyat alıcıdır; piyasa fiyatını tek başına değiştiremez.',
      D: '$P < \\min AC$ iken aşırı kâr değil iktisadi zarar söz konusudur.',
      E: 'Kâr maksimizasyonu veya zarar minimizasyonu $MC = MR$ koşuluyla sağlanır.',
    },
    initialDifficulty: 'hard',
    cognitiveLevel: 'analysis',
    createdAt: daysAgoIso(20),
    updatedAt: daysAgoIso(5),
  },
  {
    id: 'mikro-0010',
    subjectId: 'mikro',
    topicId: 'mikro-u10',
    subtopicId: 'mikro-u10-k4',
    examTags: ['kpss-a', 'sayistay'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Tam rekabet piyasasında faaliyet gösteren bir firmanın kısa dönem toplam maliyet fonksiyonu $TC = Q^3 - 6Q^2 + 30Q + 50$ şeklindedir. Bu firmanın kısa dönem kapanma (üretimi durdurma) fiyatı kaç TL\'dir?',
    options: {
      A: '15 TL',
      B: '18 TL',
      C: '21 TL',
      D: '24 TL',
      E: '30 TL',
    },
    correctOption: 'C',
    hint: 'Önce sabit maliyeti (50) ayırıp $AVC = TVC / Q$ fonksiyonunu yazın ve türevini sıfıra eşitleyerek $\\min AVC$ değerini bulun.',
    solution:
      'Toplam değişken maliyet: $TVC = Q^3 - 6Q^2 + 30Q$.\nOrtalama değişken maliyet: $AVC = \\frac{TVC}{Q} = Q^2 - 6Q + 30$.\nMinimum nokta için türev: $\\frac{dAVC}{dQ} = 2Q - 6 = 0 \\implies Q = 3$.\nKapanma fiyatı ($\\min AVC$): $AVC(3) = 3^2 - 6(3) + 30 = 9 - 18 + 30 = 21$ TL.',
    distractorAnalysis: {
      A: '$Q=3$ yerine yanlışlıkla $MC$ minimumu ($Q=2$) konulursa hatalı sonuca gidilir.',
      B: '$MC(2) = 3(4) - 12(2) + 30 = 18$ TL olup bu $MC$\'nin minimumudur, kapanma fiyatı değildir.',
      D: 'Aritmetik işlem hatası sonucu elde edilen çeldiricidir.',
      E: '30 TL, $Q=0$ noktasındaki $AVC$ başlangıç değeridir, minimum değildir.',
    },
    initialDifficulty: 'hard',
    cognitiveLevel: 'application',
    createdAt: daysAgoIso(18),
    updatedAt: daysAgoIso(4),
  },
  {
    id: 'mikro-0011',
    subjectId: 'mikro',
    topicId: 'mikro-u8',
    subtopicId: 'mikro-u8-k3',
    examTags: ['kpss-a', 'kaymakamlik'],
    questionType: 'multiple_choice',
    status: 'active',
    stem: 'Kısa dönem üretim teorisinde emeğin marjinal ürünü ($MP_L$) ile ortalama ürünü ($AP_L$) arasındaki ilişkiye göre, firmanın rasyonel üretim bölgesi (2. Bölge) hangi iki nokta arasında yer alır?',
    options: {
      A: '$MP_L$\'nin maksimum olduğu nokta ile $AP_L$\'nin maksimum olduğu nokta arasında',
      B: '$AP_L$\'nin maksimum olduğu ($MP_L = AP_L$) nokta ile $TP_L$\'nin maksimum olduğu ($MP_L = 0$) nokta arasında',
      C: 'Orijin noktası ile $MP_L$\'nin maksimum olduğu nokta arasında',
      D: '$MP_L = 0$ noktasından sonra $TP_L$\'nin azaldığı bölgede',
      E: '$AP_L = 0$ ile $MC = 0$ noktaları arasında',
    },
    correctOption: 'B',
    hint: '1. bölgede ortalama ürün hâlâ artmaktadır, 3. bölgede ise marjinal ürün negatiftir.',
    solution:
      '1. Bölge $AP_L$\'nin maksimum olduğu ($MP_L = AP_L$) noktaya kadar sürer; bu bölgede sabit girdi atıldır. 3. Bölge $MP_L < 0$ iken başlar; bu bölgede ek işçi toplam üretimi azaltır. Dolayısıyla iktisaden rasyonel olan 2. üretim bölgesi $AP_L = \\max$ ($MP_L = AP_L$) ile $TP_L = \\max$ ($MP_L = 0$) arasında yer alır.',
    distractorAnalysis: {
      A: 'Bu aralık 1. bölgenin içindedir; $AP_L$ hâlâ arttığı için rasyonel değildir.',
      C: 'Artan marjinal verimler alt bölgesidir ve 1. bölge içinde kalır.',
      D: 'Bu bölge 3. bölgedir; ek işçi toplam çıktıyı düşürdüğünden irrasyoneldir.',
      E: 'Ekonomik olarak geçersiz bir tanımdır.',
    },
    initialDifficulty: 'easy',
    cognitiveLevel: 'knowledge',
    createdAt: daysAgoIso(15),
    updatedAt: daysAgoIso(3),
  },
  {
    id: 'mikro-0012',
    subjectId: 'mikro',
    topicId: 'mikro-u9',
    subtopicId: 'mikro-u9-k3',
    examTags: ['kpss-a'],
    questionType: 'multiple_choice',
    status: 'retired',
    stem: 'Emekliye ayrılmış örnek soru: Kısa dönemde toplam sabit maliyet artarsa marjinal maliyet eğrisi yukarı kayar ifadesi hatalı bulunduğu için iptal edilmiştir.',
    options: {
      A: 'Yukarı kayar',
      B: 'Aşağı kayar',
      C: 'Değişmez',
      D: 'Sıfıra eşitlenir',
      E: 'Negatif olur',
    },
    correctOption: 'C',
    hint: 'Bu soru yumuşak silme (retired) testi için arşivlenmiştir.',
    solution:
      'Sabit maliyet türevi sıfır olduğundan $MC$ değişmez. Soru kökü hatalı kurgulandığı için emekliye ayrılmıştır (retired).',
    distractorAnalysis: {
      A: 'Hatalı şık.',
      B: 'Hatalı şık.',
    },
    initialDifficulty: 'easy',
    cognitiveLevel: 'knowledge',
    createdAt: daysAgoIso(40),
    updatedAt: daysAgoIso(2),
  },
];

/* ---------------- VARSAYILAN POLİTİKALAR VE BAŞLANGIÇ DEPOLARI ---------------- */

export const DEFAULT_POOL_POLICY: PoolMixingPolicy = {
  calibrationThreshold: 50,
  difficultyErrorThreshold: 0.65,
  injectionBlockSize: 5,
  injectionStrategy: 'random_within_block',
  showCalibrationBadge: false,
  minValidSolveSeconds: 3,
  tiers: {
    free: { allowPureRatedFilter: false },
    premium: { allowPureRatedFilter: true },
  },
};

export function createSeedContentStore(): ContentStore {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exams: [
      {
        id: 'kpss-a',
        name: 'KPSS A Grubu',
        shortName: 'KPSS A',
        description: 'Kamu Personel Seçme Sınavı — Alan Bilgisi (İktisat, Hukuk, Maliye, Muhasebe)',
      },
      {
        id: 'sayistay',
        name: 'Sayıştay Denetçi Yardımcılığı',
        shortName: 'Sayıştay',
        description: 'Sayıştay Eleme ve Yazılı Sınavı İktisat Alanı',
      },
      {
        id: 'kaymakamlik',
        name: 'Kaymakam Adaylığı',
        shortName: 'Kaymakamlık',
        description: 'İçişleri Bakanlığı Kaymakam Adaylığı İktisat Alanı',
      },
    ],
    subjects: [
      {
        id: 'mikro',
        code: 'mikro',
        name: 'Mikro İktisat',
        examTags: ['kpss-a', 'sayistay', 'kaymakamlik'],
        description:
          '4 öğrenme fazı, 14 ünite ve 95 mikro adımdan oluşan kapsamlı KPSS A / AUZEF uyumlu Mikro İktisat müfredatı.',
      },
    ],
    topics: MIKRO_CURRICULUM_TOPICS,
    subtopics: SEED_SUBTOPICS,
    summaries: SEED_SUMMARIES,
    questions: SEED_QUESTIONS,
    updatedAt: new Date().toISOString(),
  };
}

export function createEmptyProgressStore(): ProgressStore {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    questionProgress: {},
    topicProgress: {},
    dailyActivity: {},
    syncQueue: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createDemoProgressStore(): ProgressStore {
  const now = new Date().toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    questionProgress: {
      // 1. Ünite: 4 soru çözülmüş (3 doğru, 1 yanlış -> %75 başarı), 16 gün önce çalışıldığı için "Tekrar Zamanı" sinyali verir
      'mikro-0001': {
        status: 'correct',
        attempts: 1,
        correctCount: 1,
        wrongCount: 0,
        markedForReview: false,
        totalTimeSeconds: 42,
        lastSolvedAt: daysAgoIso(16),
        updatedAt: daysAgoIso(16),
      },
      'mikro-0002': {
        status: 'wrong',
        attempts: 1,
        correctCount: 0,
        wrongCount: 1,
        markedForReview: true,
        totalTimeSeconds: 68,
        lastSolvedAt: daysAgoIso(16),
        updatedAt: daysAgoIso(16),
      },
      'mikro-0003': {
        status: 'correct',
        attempts: 1,
        correctCount: 1,
        wrongCount: 0,
        markedForReview: false,
        totalTimeSeconds: 34,
        lastSolvedAt: daysAgoIso(16),
        updatedAt: daysAgoIso(16),
      },
      'mikro-0004': {
        status: 'correct',
        attempts: 1,
        correctCount: 1,
        wrongCount: 0,
        markedForReview: false,
        totalTimeSeconds: 26,
        lastSolvedAt: daysAgoIso(16),
        updatedAt: daysAgoIso(16),
      },
      // 2. Ünite: 3 soru çözülmüş, 2 yanlış -> %33 başarı ("Zayıf Konu" sinyali aktif)
      'mikro-0005': {
        status: 'wrong',
        attempts: 2,
        correctCount: 0,
        wrongCount: 2,
        markedForReview: true,
        totalTimeSeconds: 112,
        lastSolvedAt: daysAgoIso(1),
        updatedAt: daysAgoIso(1),
      },
      'mikro-0006': {
        status: 'wrong',
        attempts: 1,
        correctCount: 0,
        wrongCount: 1,
        markedForReview: true,
        totalTimeSeconds: 51,
        lastSolvedAt: daysAgoIso(1),
        updatedAt: daysAgoIso(1),
      },
      'mikro-0007': {
        status: 'correct',
        attempts: 1,
        correctCount: 1,
        wrongCount: 0,
        markedForReview: false,
        totalTimeSeconds: 47,
        lastSolvedAt: daysAgoIso(0),
        updatedAt: daysAgoIso(0),
      },
      // Emekli soru geçmişte çözülmüş — aktif paydaya dahil edilmeyerek %100+/NaN koruması canlı kanıtlanır
      'mikro-0012': {
        status: 'correct',
        attempts: 1,
        correctCount: 1,
        wrongCount: 0,
        markedForReview: false,
        totalTimeSeconds: 22,
        lastSolvedAt: daysAgoIso(20),
        updatedAt: daysAgoIso(20),
      },
    },
    topicProgress: {
      'mikro-u6': {
        summaryRead: true,
        summaryReadCount: 2,
        lastStudiedAt: daysAgoIso(16),
        notes: 'Cobb-Douglas harcama payı soruları tekrar edilecek.',
      },
      'mikro-u6-k7': {
        summaryRead: true,
        summaryReadCount: 1,
        lastStudiedAt: daysAgoIso(16),
        notes: 'Teğetlik ve köşe çözümü ayrımına dikkat.',
      },
      'mikro-u3': {
        summaryRead: false,
        summaryReadCount: 0,
        lastStudiedAt: daysAgoIso(1),
      },
    },
    dailyActivity: {
      [dateKeyDaysAgo(6)]: { solvedCount: 5, correctCount: 4, wrongCount: 1, timeSpentSeconds: 210 },
      [dateKeyDaysAgo(5)]: { solvedCount: 8, correctCount: 6, wrongCount: 2, timeSpentSeconds: 340 },
      [dateKeyDaysAgo(4)]: { solvedCount: 4, correctCount: 3, wrongCount: 1, timeSpentSeconds: 175 },
      [dateKeyDaysAgo(3)]: { solvedCount: 10, correctCount: 7, wrongCount: 3, timeSpentSeconds: 430 },
      [dateKeyDaysAgo(2)]: { solvedCount: 6, correctCount: 5, wrongCount: 1, timeSpentSeconds: 255 },
      [dateKeyDaysAgo(1)]: { solvedCount: 7, correctCount: 3, wrongCount: 4, timeSpentSeconds: 320 },
      [dateKeyDaysAgo(0)]: { solvedCount: 4, correctCount: 3, wrongCount: 1, timeSpentSeconds: 185 },
    },
    syncQueue: [],
    updatedAt: now,
  };
}

export function createSeedTelemetryStore(): TelemetryStore {
  const now = new Date().toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    questionTelemetry: {
      'mikro-0001': {
        questionId: 'mikro-0001',
        totalAttempts: 64,
        correctCount: 38,
        wrongCount: 26,
        optionDistribution: { A: 14, B: 5, C: 38, D: 4, E: 3 },
        hintUsedCount: 12,
        avgTimeSeconds: 44,
        calculatedDifficulty: 'medium',
        updatedAt: now,
      },
      'mikro-0002': {
        questionId: 'mikro-0002',
        totalAttempts: 58,
        correctCount: 18,
        wrongCount: 40,
        optionDistribution: { A: 4, B: 18, C: 26, D: 6, E: 4 },
        hintUsedCount: 21,
        avgTimeSeconds: 69,
        calculatedDifficulty: 'hard',
        updatedAt: now,
      },
      'mikro-0003': {
        questionId: 'mikro-0003',
        totalAttempts: 12,
        correctCount: 8,
        wrongCount: 4,
        optionDistribution: { A: 1, B: 3, C: 8, D: 0, E: 0 },
        hintUsedCount: 2,
        avgTimeSeconds: 38,
        calculatedDifficulty: 'unrated',
        updatedAt: now,
      },
      'mikro-0004': {
        questionId: 'mikro-0004',
        totalAttempts: 55,
        correctCount: 46,
        wrongCount: 9,
        optionDistribution: { A: 5, B: 2, C: 46, D: 1, E: 1 },
        hintUsedCount: 4,
        avgTimeSeconds: 28,
        calculatedDifficulty: 'easy',
        updatedAt: now,
      },
      'mikro-0005': {
        questionId: 'mikro-0005',
        totalAttempts: 72,
        correctCount: 22,
        wrongCount: 50,
        optionDistribution: { A: 22, B: 11, C: 7, D: 28, E: 4 },
        hintUsedCount: 19,
        avgTimeSeconds: 61,
        calculatedDifficulty: 'hard',
        updatedAt: now,
      },
      'mikro-0006': {
        questionId: 'mikro-0006',
        totalAttempts: 61,
        correctCount: 37,
        wrongCount: 24,
        optionDistribution: { A: 9, B: 37, C: 8, D: 3, E: 4 },
        hintUsedCount: 10,
        avgTimeSeconds: 49,
        calculatedDifficulty: 'medium',
        updatedAt: now,
      },
      'mikro-0007': {
        questionId: 'mikro-0007',
        totalAttempts: 14,
        correctCount: 9,
        wrongCount: 5,
        optionDistribution: { A: 4, B: 1, C: 0, D: 9, E: 0 },
        hintUsedCount: 3,
        avgTimeSeconds: 52,
        calculatedDifficulty: 'unrated',
        updatedAt: now,
      },
      'mikro-0008': {
        questionId: 'mikro-0008',
        totalAttempts: 9,
        correctCount: 5,
        wrongCount: 4,
        optionDistribution: { A: 3, B: 5, C: 1, D: 0, E: 0 },
        hintUsedCount: 1,
        avgTimeSeconds: 39,
        calculatedDifficulty: 'unrated',
        updatedAt: now,
      },
      'mikro-0009': {
        questionId: 'mikro-0009',
        totalAttempts: 68,
        correctCount: 20,
        wrongCount: 48,
        optionDistribution: { A: 34, B: 20, C: 6, D: 5, E: 3 },
        hintUsedCount: 17,
        avgTimeSeconds: 57,
        calculatedDifficulty: 'hard',
        updatedAt: now,
      },
      'mikro-0010': {
        questionId: 'mikro-0010',
        totalAttempts: 54,
        correctCount: 29,
        wrongCount: 25,
        optionDistribution: { A: 5, B: 15, C: 29, D: 3, E: 2 },
        hintUsedCount: 14,
        avgTimeSeconds: 74,
        calculatedDifficulty: 'medium',
        updatedAt: now,
      },
      'mikro-0011': {
        questionId: 'mikro-0011',
        totalAttempts: 11,
        correctCount: 9,
        wrongCount: 2,
        optionDistribution: { A: 2, B: 9, C: 0, D: 0, E: 0 },
        hintUsedCount: 1,
        avgTimeSeconds: 31,
        calculatedDifficulty: 'unrated',
        updatedAt: now,
      },
    },
    feedbacks: [
      {
        id: 'fb-1001',
        questionId: 'mikro-0005',
        userId: 'usr-kpss-02',
        username: 'IktisatYolcusu',
        reason: 'insufficient_solution',
        note: 'Amoroso-Robinson bağlantısı bir adım daha açık yazılabilir.',
        status: 'open',
        createdAt: daysAgoIso(2),
      },
      {
        id: 'fb-1002',
        questionId: 'mikro-0009',
        userId: 'usr-kpss-05',
        username: 'MaliyeAdayi',
        reason: 'high_quality',
        note: 'Grafik üzerindeki aşırı kâr ve kapanma noktası çok net olmuş.',
        status: 'reviewed',
        createdAt: daysAgoIso(1),
      },
    ],
    updatedAt: now,
  };
}

export function createSeedPreferencesStore(): PreferencesAndGamificationStore {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    experienceMode: 'adult_academic',
    selectedPalette: 'amoled',
    studyPrefs: {
      showTimer: true,
      enableKeyboardShortcuts: true,
      defaultExamId: 'kpss-a',
      answerRevealMode: 'instant',
    },
    poolPolicy: { ...DEFAULT_POOL_POLICY },
    featureFlags: {
      enableLeaderboard: true,
      enableSupportCenter: true,
      enableMistakeBook: true,
      enableProgressCockpit: true,
      enableTimedMockExam: true,
      enableQuestionReporting: true,
      enableHints: true,
      enableOptionElimination: true,
    },
    customThemeTokens: {},
    customToneDictionary: {},
    gamification: {
      currentStreak: 7,
      longestStreak: 12,
      lastActiveDate: dateKeyDaysAgo(0),
      badges: ['ilk-adim', 'yedi-gun-seri'],
      miniGameScores: {},
    },
    updatedAt: new Date().toISOString(),
  };
}

export const DEFAULT_BANNED_WORDS = [
  'admin',
  'moderator',
  'yetkili',
  'yonetici',
  'kufur',
  'hakaret',
  'aptal',
  'salak',
  'dolandirici',
  'reklam',
  'bahis',
  'kumar',
  'telegram',
  'whatsapp',
  'instagram',
];

export function createSeedCommunityStore(): UserAndCommunityStore {
  const now = new Date().toISOString();
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    profile: {
      userId: 'usr-local-active',
      username: 'AnadoluAdayi',
      role: 'student',
      tier: 'free',
      status: 'active',
      forceRename: false,
      createdAt: daysAgoIso(21),
      updatedAt: now,
    },
    bannedWords: [...DEFAULT_BANNED_WORDS],
    leaderboard: [
      {
        userId: 'usr-kpss-01',
        username: 'MulkMufettisi',
        examId: 'kpss-a',
        weeklyScore: 940,
        overallScore: 4820,
        solvedCount: 218,
        accuracyPercent: 86,
        updatedAt: daysAgoIso(0),
      },
      {
        userId: 'usr-kpss-02',
        username: 'IktisatYolcusu',
        examId: 'kpss-a',
        weeklyScore: 810,
        overallScore: 4290,
        solvedCount: 194,
        accuracyPercent: 82,
        updatedAt: daysAgoIso(0),
      },
      {
        userId: 'usr-kpss-03',
        username: 'SayistayHedef',
        examId: 'kpss-a',
        weeklyScore: 760,
        overallScore: 3910,
        solvedCount: 175,
        accuracyPercent: 79,
        updatedAt: daysAgoIso(0),
      },
      {
        userId: 'usr-kpss-04',
        username: 'AnkaraKariyer',
        examId: 'kpss-a',
        weeklyScore: 685,
        overallScore: 3440,
        solvedCount: 162,
        accuracyPercent: 76,
        updatedAt: daysAgoIso(1),
      },
      {
        userId: 'usr-kpss-05',
        username: 'MaliyeAdayi',
        examId: 'kpss-a',
        weeklyScore: 620,
        overallScore: 3120,
        solvedCount: 148,
        accuracyPercent: 74,
        updatedAt: daysAgoIso(1),
      },
      {
        userId: 'usr-local-active',
        username: 'AnadoluAdayi',
        examId: 'kpss-a',
        weeklyScore: 420,
        overallScore: 1680,
        solvedCount: 44,
        accuracyPercent: 70,
        updatedAt: daysAgoIso(0),
      },
      {
        userId: 'usr-kpss-06',
        username: 'DengeAnalisti',
        examId: 'kpss-a',
        weeklyScore: 350,
        overallScore: 1410,
        solvedCount: 72,
        accuracyPercent: 68,
        updatedAt: daysAgoIso(2),
      },
    ],
    supportTickets: [
      {
        id: 'DST-4102',
        userId: 'usr-local-active',
        username: 'AnadoluAdayi',
        category: 'content_error',
        subject: 'mikro-0005 sorusundaki MR adımı hakkında',
        status: 'answered',
        escalatedToAdmin: false,
        metadata: {
          theme: 'amoled',
          viewport: '1440x900',
          appVersion: '1.0.0-faz1',
          buildTarget: 'web',
        },
        messages: [
          {
            id: 'msg-1',
            senderRole: 'student',
            senderName: 'AnadoluAdayi',
            body: 'Doğrusal talep eğrisinde MR eğiminin neden talep eğiminin 2 katı olduğunu çözüm notuna ekleyebilir misiniz?',
            createdAt: daysAgoIso(2),
          },
          {
            id: 'msg-2',
            senderRole: 'moderator',
            senderName: 'DestekMod',
            body: 'Geri bildiriminiz için teşekkürler. İlgili öneriyi içerik editörüne ilettik, özet kartına da Amoroso-Robinson ilişkisi eklendi.',
            createdAt: daysAgoIso(1),
          },
        ],
        createdAt: daysAgoIso(2),
        updatedAt: daysAgoIso(1),
      },
      {
        id: 'DST-4109',
        userId: 'usr-kpss-06',
        username: 'DengeAnalisti',
        category: 'account_tier',
        subject: 'Puanlanmış havuz filtresi hakkında bilgi',
        status: 'open',
        escalatedToAdmin: false,
        metadata: {
          theme: 'paper',
          viewport: '390x844',
          appVersion: '1.0.0-faz1',
          buildTarget: 'mobile',
        },
        messages: [
          {
            id: 'msg-3',
            senderRole: 'student',
            senderName: 'DengeAnalisti',
            body: 'Ücretsiz pakette yeni soruların test içine nasıl karıştırıldığını öğrenmek istiyorum.',
            createdAt: daysAgoIso(0),
          },
        ],
        createdAt: daysAgoIso(0),
        updatedAt: daysAgoIso(0),
      },
    ],
    auditLogs: [
      {
        id: 'aud-seed-1',
        actorRole: 'admin',
        actorName: 'SistemMimar',
        action: 'SORU_EMEKLI',
        target: 'mikro-0012',
        details: 'Hatalı sabit maliyet kurgusu nedeniyle soru yumuşak silme (retired) statüsüne alındı.',
        createdAt: daysAgoIso(2),
      },
      {
        id: 'aud-seed-2',
        actorRole: 'moderator',
        actorName: 'DestekMod',
        action: 'BILET_YANIT',
        target: 'DST-4102',
        details: 'Öğrenci içerik önerisi yanıtlandı.',
        createdAt: daysAgoIso(1),
      },
    ],
    updatedAt: now,
  };
}
