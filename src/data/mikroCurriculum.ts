import type {
  CurriculumDifficultyLabel,
  SubtopicDefinition,
  TopicDefinition,
} from '../types';

export interface CurriculumPhaseDefinition {
  order: number;
  name: string;
  shortName: string;
  unitRange: string;
}

export const MIKRO_CURRICULUM_PHASES: CurriculumPhaseDefinition[] = [
  { order: 1, name: 'Faz 1: Temeller', shortName: 'Faz 1', unitRange: 'Ünite 1–2' },
  { order: 2, name: 'Faz 2: Piyasa Mekanizması', shortName: 'Faz 2', unitRange: 'Ünite 3–5' },
  { order: 3, name: 'Faz 3: Karar Birimleri', shortName: 'Faz 3', unitRange: 'Ünite 6–9' },
  { order: 4, name: 'Faz 4: Piyasalar ve Refah', shortName: 'Faz 4', unitRange: 'Ünite 10–14' },
];

type RawCurriculumRow = readonly [
  seq: number,
  phaseOrder: number,
  phase: string,
  unitNo: number,
  unitTitle: string,
  code: string,
  subtopicTitle: string,
  learningObjectives: string,
  prerequisitesRaw: string,
  difficultyLabel: CurriculumDifficultyLabel,
  estimatedMinutes: number,
  sourceRef: string,
];

/**
 * Resmi Mikro İktisat Başlangıç Müfredatı (14 Ünite · 4 Öğrenme Fazı · 95 Mikro Adım / Kazanım).
 * Kaynak: Mikro_Iktisat_Baslangic_Mufredati.csv (birebir korunmuştur).
 */
const RAW_MIKRO_CURRICULUM_ROWS: readonly RawCurriculumRow[] = [
  [1, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.1', 'İktisat Biliminin Tanımı, Kökeni ve Kıtlık Kavramı', 'Oikonomia/iktisat kökeni, kıt kaynaklar – sınırsız ihtiyaçlar çelişkisi, sıfır fiyatta talep fazlası ölçütü ve tercih zorunluluğu.', 'Yok', 'Başlangıç', 25, 'AUZEF 1. Hafta'],
  [2, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.2', 'İhtiyaç Kavramı, Sınıflandırılması ve Özellikleri', 'Zorunlu (birincil) ve kültürel (ikincil) ihtiyaçlar; ihtiyaçların 5 temel özelliği (sınırsızlık, şiddet farkı, doyma, ikame, yinelenme) ve istisnaları.', '1.1', 'Başlangıç', 25, 'AUZEF 1. Hafta'],
  [3, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.3', 'Mal ve Hizmet Ayrımı ile Temel Mal Sınıflandırmaları', 'Somut mal – soyut hizmet (kişisel/ticari); serbest mal – ekonomik mal; dayanıklı/dayanıksız; tüketim, ara mal, nihai mal ve sermaye malı (kullanım amacı ölçütü).', '1.2', 'Başlangıç', 35, 'AUZEF 1. Hafta'],
  [4, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.4', 'İkame Mallar, Tamamlayıcı Mallar ve Fayda Kavramı', 'Birbirinin yerine kullanılan (ikame) ve birlikte kullanılan (tamamlayıcı) mallar; iktisadi fayda, kullanım değeri ve mübadele değeri (Su-Elmas paradoksu giriş).', '1.3', 'Başlangıç', 25, 'AUZEF 1. Hafta'],
  [5, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.5', 'Üretim Kavramı ve Dört Üretim Faktörü ile Gelirleri', 'Üretimin 4 fayda boyutu (şekil, yer, zaman, mülkiyet); Emek (ücret), Doğal Kaynak/Toprak (rant), Fiziki Sermaye (faiz), Girişimci (kâr); fiziki vs finansal sermaye ve beşerî sermaye.', '1.3', 'Başlangıç', 30, 'AUZEF 1. Hafta'],
  [6, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.6', 'Ekonomik Karar Birimleri ve Dairesel Gelir-Harcama Akımı', 'Hanehalkı, firma, devlet ve dış dünya aktörleri; mal ve faktör piyasalarında reel akım ile parasal akım ilişkisi; sızıntılar ve enjeksiyonlar.', '1.5', 'Başlangıç', 30, 'AUZEF 1. Hafta'],
  [7, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.7', 'Temel Ekonomik Sorunlar ve Ekonomik Sistemler', 'Ne, nasıl, kim için üretilecek soruları; tam kullanım, etkin kullanım ve büyüme; piyasa ekonomisi (fiyat mekanizması), kumanda ekonomisi ve karma ekonomi.', '1.6', 'Başlangıç', 30, 'AUZEF 1. Hafta'],
  [8, 1, 'Faz 1: Temeller', 1, 'İktisada Giriş ve Temel Kavramlar', '1.8', 'Mikro İktisat – Makro İktisat ve Pozitif – Normatif İktisat', 'Ağaç-orman benzetmesi, göreli fiyat vs fiyatlar genel düzeyi; test edilebilir nesnel önermeler (pozitif) vs değer yargıları (normatif).', '1.1', 'Başlangıç', 25, 'AUZEF 1. Hafta'],

  [9, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.1', 'İktisatta Bilimsel Yöntem, Varsayımlar ve Ceteris Paribus', 'Tümevarım (endüksiyon) ve tümdengelim (dedüksiyon), iktisadi modellerde soyutlama, ceteris paribus varsayımı ve iktisat yasalarının eğilimsel niteliği.', '1.8', 'Başlangıç', 25, 'AUZEF 1. Hafta'],
  [10, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.2', 'İktisadi Rasyonalite (Homo Economicus) ve Tercih Aksiyomları', 'Rasyonel davranışın anlamı; tam bilgi, tamlık (completeness), geçişkenlik (transitivity) ve doyumsuzluk varsayımları.', '2.1', 'Başlangıç', 25, 'AUZEF 1. Hafta'],
  [11, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.3', 'Değişken Türleri: Stok–Akım, İçsel–Dışsal, Nominal–Reel', 'Zaman boyutu testi (stok vs akım), model içi/dışı değişkenler (endojen vs eksojen), kesin reel dönüşüm ve Fisher denklemi girişi.', '2.1', 'Başlangıç', 35, 'AUZEF 1. Hafta'],
  [12, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.4', 'Analiz Yöntemleri ve İktisadi Düşünme Hataları', 'Statik, karşılaştırmalı statik ve dinamik analiz; kısmi denge (Marshall) vs genel denge (Walras); bileşim yanılgısı, bölünme yanılgısı ve post hoc yanılgısı.', '2.3', 'Başlangıç', 30, 'AUZEF 1. Hafta'],
  [13, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.5', 'İktisatta Grafik Okuma, Fonksiyonlar ve Eğim Kavramı', 'Doğrusal fonksiyonlarda pozitif/negatif/sıfır/sonsuz eğim, eksen kesim noktaları; eğri üzerinde hareket ile eğrinin kayması arasındaki temel kural.', '2.1', 'Başlangıç', 35, 'AUZEF 1. Hafta'],
  [14, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.6', 'Doğrusal Olmayan Eğrilerde Teğet, Işın Eğimi ve Marjinal Analiz', 'Ters-U ve U biçimli eğrilerde zirve/dip eğimleri; ışın eğimi (ortalama) ile teğet eğimi (marjinal) ilişkisi; MB = MC optimizasyon kuralı ve batık maliyet (sunk cost).', '2.5', 'Orta', 35, 'AUZEF 1. Hafta'],
  [15, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.7', 'Fırsat Maliyeti, Açık/Örtük Maliyetler ve İktisadi Kâr', 'Vazgeçilen en iyi ikinci alternatif kuralı, zaman maliyeti, açık + örtük maliyet toplamı, muhasebe kârı – iktisadi kâr – normal kâr ayrımı.', '1.1, 2.6', 'Başlangıç', 35, 'AUZEF 1. Hafta'],
  [16, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.8', 'Üretim Olanakları Eğrisi (ÜOE): Varsayımlar, Bölgeler ve MRT', 'ÜOE\'nin çizimi, iç bölge (eksik istihdam), sınır üzeri (üretim etkinliği) ve dış bölge (ulaşılamaz); Marjinal Dönüşüm Oranı (MRT) hesaplaması.', '2.5, 2.7', 'Orta', 40, 'AUZEF 1. Hafta'],
  [17, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.9', 'ÜOE\'nin Geometrik Şekilleri ve Kayması (Büyüme / Daralma)', 'İçbükey (artan FM), doğrusal (sabit FM), dışbükey (azalan FM) ÜOE nedenleri; simetrik ve asimetrik kaymalar, sermaye birikimi (brüt yatırım vs amortisman).', '2.8', 'Orta', 40, 'AUZEF 1. Hafta'],
  [18, 1, 'Faz 1: Temeller', 2, 'İktisadi Analiz Araçları, Grafik Okuma ve ÜOE', '2.10', 'Uzmanlaşma, Karşılaştırmalı Üstünlük ve Dış Ticaret Kazancı', 'Mutlak üstünlük vs karşılaştırmalı üstünlük (Ricardo), ticaret haddi aralığı ve dış ticaretin Tüketim Olanakları Sınırını (TOS) genişletmesi.', '2.8, 2.9', 'Orta', 35, 'AUZEF 1. Hafta'],

  [19, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.1', 'Etkin Talep Kavramı, Talep Kanunu ve Talep Fonksiyonu', 'Satın alma isteği + gücü; fiyat-miktar ters yönlü ilişkisi (ikame ve gelir etkisi sezgisi), Marshall eksen geleneği (P dikey, Q yatay) ve talep denklemi.', '1.4, 2.5', 'Başlangıç', 30, 'AUZEF 2. Hafta | BH Böl. 4'],
  [20, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.2', 'Talep Eğrisi Üzerinde Hareket ve Talebin Kayması', 'Malın kendi fiyatı değişince eğri üzerinde hareket; gelir, ilişkili mal fiyatları, zevk/tercih, beklenti ve nüfus değişince eğrinin sağa/sola kayması.', '2.5, 3.1', 'Başlangıç', 35, 'AUZEF 2. Hafta | BH Böl. 4'],
  [21, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.3', 'Bireysel Talepten Piyasa Talebine Geçiş ve Ağ Dışsallıkları', 'Özel mallarda yatay toplama (kırık piyasa talebi), sürü etkisi (Bandwagon – talebi yatıklaştırır) ve züppe etkisi (Snob – talebi dikleştirir).', '3.1, 3.2', 'Orta', 35, 'AUZEF 2. Hafta | BH Böl. 4'],
  [22, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.4', 'Talep Kanununun İstisnaları: Giffen ve Veblen Malları', 'Pozitif eğimli talep eğrisi durumları; Giffen malı (düşük mal + güçlü gelir etkisi) ile Veblen malı (prestij/gösteriş) arasındaki temel fark.', '3.1', 'Başlangıç', 25, 'AUZEF 2. Hafta | BH Böl. 4'],
  [23, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.5', 'Talebin Fiyat Esnekliği: Nokta ve Yay (Orta Nokta) Hesabı', 'Esneklik mantığı (yüzdesel tepki), nokta ve yay esnekliği formülleri, eğim ile esneklik farkı ve ters talep fonksiyonunda türev alma.', '2.5, 3.1', 'Orta', 40, 'AUZEF 2. Hafta | BH Böl. 5'],
  [24, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.6', 'Doğrusal Talep Eğrisinde Esneklik ve Özel Talep Eğrileri', 'Doğrusal eğride yukarıdan aşağıya esneklik değişimi (∞ -> 1 -> 0); tam esnek (yatay), tam inelastik (dikey) ve birim esnek (dikdörtgen hiperbol) eğriler.', '3.5', 'Orta', 35, 'AUZEF 2. Hafta | BH Böl. 5'],
  [25, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.7', 'Fiyat Esnekliğinin Belirleyicileri ve Toplam Hasılat (TR) İlişkisi', 'İkame çokluğu, bütçe payı, zorunluluk ve zaman faktörü; fiyat değişiminin toplam hasılata (TR) etkisi ve Amoroso-Robinson ilişkisine giriş.', '3.5, 3.6', 'Orta', 35, 'AUZEF 2. Hafta | BH Böl. 5'],
  [26, 2, 'Faz 2: Piyasa Mekanizması', 3, 'Talep Teorisi ve Talebin Esnekliği', '3.8', 'Talebin Gelir Esnekliği ve Çapraz Fiyat Esnekliği', 'Gelir esnekliğine göre düşük (<0), zorunlu (0–1) ve lüks (>1) mallar; Engel toplulaştırma kuralı; çapraz esnekliğe göre ikame (>0), tamamlayıcı (<0), bağımsız (=0) mallar.', '1.4, 3.5', 'Orta', 40, 'AUZEF 2. Hafta | BH Böl. 6'],

  [27, 2, 'Faz 2: Piyasa Mekanizması', 4, 'Arz Teorisi ve Arzın Esnekliği', '4.1', 'Arz Kavramı, Arz Kanunu ve Arz Fonksiyonu', 'Üreticinin satış isteği ve gücü, fiyat-arz edilen miktar arasındaki pozitif yönlü ilişki, bireysel arzdan yatay toplamla piyasa arzına geçiş.', '2.5, 3.1', 'Başlangıç', 30, 'AUZEF 3. Hafta | BH Böl. 4'],
  [28, 2, 'Faz 2: Piyasa Mekanizması', 4, 'Arz Teorisi ve Arzın Esnekliği', '4.2', 'Arz Eğrisi Üzerinde Hareket ve Arzı Kaydıran Etkenler', 'Kendi fiyatının yarattığı hareket; girdi maliyetleri, teknoloji, vergi/sübvansiyon, üretici sayısı, üretimde rakip ve bileşik (ortak) mallar.', '2.5, 4.1', 'Başlangıç', 35, 'AUZEF 3. Hafta | BH Böl. 4'],
  [29, 2, 'Faz 2: Piyasa Mekanizması', 4, 'Arz Teorisi ve Arzın Esnekliği', '4.3', 'Özel Arz Eğrileri ve Arz Kanunu İstisnaları', 'Tam inelastik (dikey) sabit arz, tam esnek (yatay) arz ve geriye bükülen emek arzı eğrisinin temel sezgisi.', '4.1', 'Başlangıç', 25, 'AUZEF 3. Hafta | BH Böl. 4'],
  [30, 2, 'Faz 2: Piyasa Mekanizması', 4, 'Arz Teorisi ve Arzın Esnekliği', '4.4', 'Arzın Fiyat Esnekliği ve Doğrusal Arzda Eksen Kesimi Kuralı', 'Arz esnekliği formülü; orijinden geçen arzda daima es=1, dikey ekseni kesende es>1, yatay ekseni kesende es<1 pratik geometrik kuralı.', '3.5, 4.1', 'Orta', 35, 'AUZEF 3. Hafta | BH Böl. 6'],
  [31, 2, 'Faz 2: Piyasa Mekanizması', 4, 'Arz Teorisi ve Arzın Esnekliği', '4.5', 'Arz Esnekliğinin Belirleyicileri ve Zaman Dönemleri', 'Atıl kapasite, stoklama maliyeti, girdi esnekliği; Marshall\'ın çok kısa (pazar), kısa ve uzun dönem arz esnekliği karşılaştırması.', '4.4', 'Başlangıç', 25, 'AUZEF 3. Hafta | BH Böl. 6'],

  [32, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.1', 'Piyasa Dengesi, Arz/Talep Fazlası ve Kısa Taraf İlkesi', 'Denge fiyatı ve miktarının cebirsel/grafiksel çözümü; denge dışı fiyatlarda oluşan kıtlık ve bolluğun fiyat mekanizmasıyla temizlenmesi.', '3.1, 4.1', 'Başlangıç', 35, 'AUZEF 4. Hafta | BH Böl. 7'],
  [33, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.2', 'Dengenin Değişmesi: Tek Yönlü ve Eşanlı Kaymalar', 'Sadece talep veya sadece arz kayması; her iki eğrinin aynı anda aynı veya zıt yöne kaymasında kesin ve belirsiz (fiyat/miktar) sonuçlar.', '3.2, 4.2, 5.1', 'Orta', 35, 'AUZEF 4. Hafta | BH Böl. 7'],
  [34, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.3', 'Piyasa Dengesinin Kararlılığı: Walras ve Marshall Yaklaşımları', 'Walrasgil (fiyat intibakı) ve Marshallgil (miktar intibakı) uyarlanma mekanizmaları; normal ve olağandışı eğimlerde kararlılık testleri.', '2.4, 5.1', 'Orta', 40, 'AUZEF 4. Hafta | BH Böl. 7'],
  [35, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.4', 'Dinamik Denge Analizi: Örümcek Ağı (Cobweb) Teoremi', 'Tarımsal üretimde gecikmeli arz tepkisi; yakınsak (|ed|>es), ıraksak (|ed|<es) ve sabit salınımlı (|ed|=es) dengeler ile Bolluk Paradoksu (King Kanunu).', '3.7, 4.4, 5.3', 'Orta', 40, 'AUZEF 4. Hafta | BH Böl. 7'],
  [36, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.5', 'Tüketici Rantı, Üretici Rantı ve Toplumsal Refah', 'Ödeme istekliliği ile piyasa fiyatı farkı (CS), piyasa fiyatı ile satış istekliliği farkı (PS), üçgen alan hesaplamaları ve uç esnekliklerde rantlar.', '3.6, 4.3, 5.1', 'Orta', 35, 'AUZEF 4. Hafta | BH Böl. 8'],
  [37, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.6', 'Devlet Müdahaleleri: Tavan Fiyat, Taban Fiyat ve Karaborsa', 'Etkin tavan fiyat (talep fazlası, tayınlama, karaborsa, CS belirsizliği) ve etkin taban fiyat (arz fazlası, destekleme alımı, asgari ücret) analizleri.', '5.1, 5.5', 'Orta', 40, 'AUZEF 4. Hafta | BH Böl. 8'],
  [38, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.7', 'Spesifik ve Ad Valorem Vergiler, Vergi Yansıması ve Dara Kaybı', 'Verginin kanuni ve ekonomik mükellefi ayrımı, esnekliklere göre vergi paylaşımı, vergi geliri, Harberger dara kaybı üçgeni (DWL ∝ t²) ve Laffer eğrisi mantığı.', '3.5, 4.4, 5.5', 'Orta', 45, 'AUZEF 4. Hafta | BH Böl. 8'],
  [39, 2, 'Faz 2: Piyasa Mekanizması', 5, 'Piyasa Dengesi, İstikrar ve Devlet Müdahaleleri', '5.8', 'Sübvansiyon (Destekleme) Analizi ve Refah Etkisi', 'Birim sübvansiyonun arz eğrisini aşağı kaydırması, tüketici ve üretici fiyatlarına yansıması, bütçe maliyeti ve aşırı üretim kaynaklı dara kaybı.', '5.7', 'Orta', 30, 'AUZEF 4. Hafta | BH Böl. 8'],

  [40, 3, 'Faz 3: Karar Birimleri', 6, 'Tüketici Davranışları ve Fayda Teorileri', '6.1', 'Kardinal Fayda Yaklaşımı: Toplam Fayda ve Marjinal Fayda', 'Faydanın ölçülebilirliği (util) varsayımı, Toplam Fayda (TU) – Marjinal Fayda (MU) ilişkisi, doyma noktası ve Azalan Marjinal Fayda Yasası (1. Gossen).', '1.4, 2.6', 'Başlangıç', 35, 'AUZEF 5. Hafta | BH Böl. 1'],
  [41, 3, 'Faz 3: Karar Birimleri', 6, 'Tüketici Davranışları ve Fayda Teorileri', '6.2', 'Kardinal Tüketici Dengesi (Eş Marjinal Fayda İlkesi)', 'İki malda bütçe kısıtı altında MUx/Px = MUy/Py dengesi (2. Gossen Yasası), dengesizlik durumlarında harcama kaydırma ve Su-Elmas paradoksunun çözümü.', '6.1', 'Orta', 35, 'AUZEF 5. Hafta | BH Böl. 1'],
  [42, 3, 'Faz 3: Karar Birimleri', 6, 'Tüketici Davranışları ve Fayda Teorileri', '6.3', 'Ordinal Fayda Yaklaşımı ve Kayıtsızlık (Farksızlık) Eğrileri', 'Faydanın sıralanabilirliği, kayıtsızlık eğrisi tanımı ve 4 temel özelliği (negatif eğimli, orijine dışbükey, kesişmez, orijinden uzaklaştıkça yüksek fayda).', '2.2, 6.1', 'Orta', 35, 'AUZEF 5. Hafta | BH Böl. 2'],
  [43, 3, 'Faz 3: Karar Birimleri', 6, 'Tüketici Davranışları ve Fayda Teorileri', '6.4', 'Marjinal İkame Oranı (MRS) ve Azalan MRS Kuralı', 'MRS\'nin geometrik (eğim) ve cebirsel (MUx/MUy) anlamı, kayıtsızlık eğrisi boyunca sağa gidildikçe MRS\'nin azalması.', '2.6, 6.3', 'Orta', 35, 'AUZEF 5. Hafta | BH Böl. 2'],
  [44, 3, 'Faz 3: Karar Birimleri', 6, 'Tüketici Davranışları ve Fayda Teorileri', '6.5', 'Özel Kayıtsızlık Eğrileri (Tam İkame, Tam Tamamlayıcı, Kötü/Nötr Mal)', 'Doğrusal (tam ikame), L-tipi Leontief (tam tamamlayıcı), pozitif eğimli (kötü mal), yatay/dikey (nötr mal) ve doyma noktalı çember eğriler.', '6.3, 6.4', 'Orta', 35, 'AUZEF 5. Hafta | BH Böl. 2'],
  [45, 3, 'Faz 3: Karar Birimleri', 6, 'Tüketici Davranışları ve Fayda Teorileri', '6.6', 'Bütçe Doğrusu (Kısıtı) ve Bütçe Doğrusunun Hareketleri', 'I = Px·X + Py·Y denklemi, eksen kesimleri, eğim (-Px/Py); gelir değişiminde paralel kayma, tek malın fiyatı değişince eksen etrafında dönme.', '2.5, 6.3', 'Başlangıç', 35, 'AUZEF 5. Hafta | BH Böl. 2'],
  [46, 3, 'Faz 3: Karar Birimleri', 6, 'Tüketici Davranışları ve Fayda Teorileri', '6.7', 'Ordinal Tüketici Dengesi: İç Çözüm ve Köşe Çözümü', 'Teğetlik koşulu (MRS = Px/Py), Cobb-Douglas fayda fonksiyonu pratik çözümü; tam ikame veya içbükey eğrilerde köşe çözümleri ve nakit/ayni yardım kıyası.', '6.4, 6.5, 6.6', 'Orta', 45, 'AUZEF 5. Hafta | BH Böl. 2'],

  [47, 3, 'Faz 3: Karar Birimleri', 7, 'Tüketici Dengesinde Değişmeler ve Talep Türetimi', '7.1', 'Gelir Değişimi: Gelir-Tüketim Eğrisi (GTE) ve Engel Eğrisi', 'Gelir arttıkça yeni denge noktalarının birleştirilmesi (GTE), buradan Engel eğrisinin türetilmesi; normal, zorunlu, lüks ve düşük mallarda GTE/Engel şekilleri.', '3.8, 6.7', 'Orta', 40, 'AUZEF 5. Hafta | BH Böl. 3'],
  [48, 3, 'Faz 3: Karar Birimleri', 7, 'Tüketici Dengesinde Değişmeler ve Talep Türetimi', '7.2', 'Fiyat Değişimi: Fiyat-Tüketim Eğrisi (FTE) ve Talep Eğrisi Türetimi', 'X malının fiyatı değiştikçe oluşan FTE\'den bireysel talep eğrisinin çıkarılması; FTE\'nin eğimi ile talebin fiyat esnekliği arasındaki ilişki.', '3.7, 6.7', 'Orta', 40, 'AUZEF 5. Hafta | BH Böl. 3'],
  [49, 3, 'Faz 3: Karar Birimleri', 7, 'Tüketici Dengesinde Değişmeler ve Talep Türetimi', '7.3', 'Fiyat Değişiminin Ayrıştırılması: İkame Etkisi ve Gelir Etkisi', 'Toplam etkinin ikame etkisi (daima ters yönlü) ve gelir etkisi (mal türüne bağlı) olarak ikiye ayrılması; normal, düşük ve Giffen mallarında yön kıyaslaması.', '3.4, 7.1, 7.2', 'İleri', 45, 'AUZEF 5. Hafta | BH Böl. 3'],
  [50, 3, 'Faz 3: Karar Birimleri', 7, 'Tüketici Dengesinde Değişmeler ve Talep Türetimi', '7.4', 'Hicks ve Slutsky Yaklaşımları ile Telafi Edilmiş Talep', 'Hicks (sabit fayda) ve Slutsky (sabit satın alma gücü) ayrımları; Hicksgil (telafi edilmiş) talep eğrisi ile Marshallgil talep eğrisinin karşılaştırılması.', '7.3', 'İleri', 40, 'Benim Hocam Böl. 3'],
  [51, 3, 'Faz 3: Karar Birimleri', 7, 'Tüketici Dengesinde Değişmeler ve Talep Türetimi', '7.5', 'Açıklanmış Tercihler Teorisi (Samuelson) – Giriş', 'Kayıtsızlık eğrisi çizmeden gözlemlenen piyasa seçimlerinden tüketici tutarlılığını test etme (Zayıf ve Güçlü Aksiyom - WARP/SARP temel mantığı).', '6.6, 6.7', 'İleri', 30, 'Benim Hocam Böl. 3'],

  [52, 3, 'Faz 3: Karar Birimleri', 8, 'Üretim Teorisi (Kısa ve Uzun Dönem)', '8.1', 'Üretim Fonksiyonu, Kısa Dönem – Uzun Dönem ve Teknoloji', 'Q = f(L, K) üretim fonksiyonu; iktisadi kısa dönem (en az bir sabit girdi) ve uzun dönem (tüm girdiler değişken) ayrımı.', '1.5', 'Başlangıç', 25, 'AUZEF 6. Hafta | BH Böl. 9'],
  [53, 3, 'Faz 3: Karar Birimleri', 8, 'Üretim Teorisi (Kısa ve Uzun Dönem)', '8.2', 'Kısa Dönem Üretim: Toplam (TP), Ortalama (AP) ve Marjinal (MP) Ürün', 'Emek girdisi arttıkça TP, AP ve MP eğrilerinin çizimi; marjinal-ortalama ilişkisi (MP, AP\'yi maksimumunda keser; MP=0 iken TP maksimumdur).', '2.6, 8.1', 'Orta', 40, 'AUZEF 6. Hafta | BH Böl. 9'],
  [54, 3, 'Faz 3: Karar Birimleri', 8, 'Üretim Teorisi (Kısa ve Uzun Dönem)', '8.3', 'Azalan Verimler Yasası ve Üretimin Üç Bölgesi', 'Sabit sermayeye eklenen emeğin marjinal veriminin düşmesi; 1. Bölge (AP artıyor), 2. Bölge (ekonomik/etkin bölge) ve 3. Bölge (MP<0) analizi.', '8.2', 'Orta', 35, 'AUZEF 6. Hafta | BH Böl. 9'],
  [55, 3, 'Faz 3: Karar Birimleri', 8, 'Üretim Teorisi (Kısa ve Uzun Dönem)', '8.4', 'Uzun Dönem Üretim: Eşürün Eğrileri ve MRTS', 'Eşürün (isoquant) eğrilerinin özellikleri, Marjinal Teknik İkame Oranı (MRTS = MPL/MPK), özel eşürün eğrileri (doğrusal, Leontief) ve ikame esnekliği.', '6.3, 6.4, 8.1', 'Orta', 40, 'AUZEF 6. Hafta | BH Böl. 10'],
  [56, 3, 'Faz 3: Karar Birimleri', 8, 'Üretim Teorisi (Kısa ve Uzun Dönem)', '8.5', 'Eşmaliyet Doğrusu, Üretici Dengesi ve Genişleme Yolu', 'TC = wL + rK eşmaliyet doğrusu, teğetlik koşulu (MPL/w = MPK/r veya MRTS = w/r), maliyet minimizasyonu/çıktı maksimizasyonu ve genişleme yolu.', '6.6, 6.7, 8.4', 'Orta', 40, 'AUZEF 6. Hafta | BH Böl. 10'],
  [57, 3, 'Faz 3: Karar Birimleri', 8, 'Üretim Teorisi (Kısa ve Uzun Dönem)', '8.6', 'Ölçeğe Göre Getiri (Artan, Sabit, Azalan) ve Cobb-Douglas', 'Tüm girdiler aynı oranda artırıldığında çıktı tepkisi; homojen fonksiyon derecesi (α + β > 1, = 1, < 1) ve Euler teoremi temel sezgisi.', '8.4, 8.5', 'Orta', 35, 'AUZEF 6. Hafta | BH Böl. 10'],

  [58, 3, 'Faz 3: Karar Birimleri', 9, 'Maliyet Analizi (Kısa ve Uzun Dönem)', '9.1', 'Maliyet Kavramları: Açık, Örtük, Fırsat ve Batık Maliyetler', 'Muhasebe maliyeti ile iktisadi maliyet farkı, normal kârın örtük maliyet içinde yer alması ve kararlarda batık maliyetin dışlanması.', '2.7', 'Başlangıç', 25, 'AUZEF 7. Hafta | BH Böl. 11'],
  [59, 3, 'Faz 3: Karar Birimleri', 9, 'Maliyet Analizi (Kısa ve Uzun Dönem)', '9.2', 'Kısa Dönem Toplam Maliyetler: TFC, TVC ve TC', 'Üretimden bağımsız sabit maliyet (TFC), üretime bağlı değişken maliyet (TVC) ve toplam maliyet (TC = TFC + TVC) eğrilerinin şekilleri.', '8.2, 9.1', 'Başlangıç', 30, 'AUZEF 7. Hafta | BH Böl. 11'],
  [60, 3, 'Faz 3: Karar Birimleri', 9, 'Maliyet Analizi (Kısa ve Uzun Dönem)', '9.3', 'Kısa Dönem Ortalama ve Marjinal Maliyetler: AFC, AVC, ATC, MC', 'Birim maliyet eğrilerinin türetilmesi; MC\'nin AVC ve ATC\'yi tam minimum noktalarında aşağıdan yukarıya kesmesi ve AFC\'nin dikdörtgen hiperbol şekli.', '2.6, 9.2', 'Orta', 40, 'AUZEF 7. Hafta | BH Böl. 11'],
  [61, 3, 'Faz 3: Karar Birimleri', 9, 'Maliyet Analizi (Kısa ve Uzun Dönem)', '9.4', 'Üretim Eğrileri ile Maliyet Eğrileri Arasındaki Ayna İlişkisi', 'MC = w/MPL ve AVC = w/APL özdeşlikleri; MP maksimumken MC minimum, AP maksimumken AVC minimum olması (azalan verim -> artan maliyet).', '8.2, 9.3', 'Orta', 35, 'AUZEF 7. Hafta | BH Böl. 11'],
  [62, 3, 'Faz 3: Karar Birimleri', 9, 'Maliyet Analizi (Kısa ve Uzun Dönem)', '9.5', 'Uzun Dönem Maliyet Eğrileri (LTC, LAC, LMC) ve Zarf Eğrisi', 'Tüm maliyetlerin değişken olması, LAC\'nin kısa dönem SAC eğrilerinin zarfı (planlama eğrisi) olması ve optimal tesis ölçeği.', '8.5, 9.3', 'Orta', 35, 'AUZEF 7. Hafta | BH Böl. 11'],
  [63, 3, 'Faz 3: Karar Birimleri', 9, 'Maliyet Analizi (Kısa ve Uzun Dönem)', '9.6', 'Ölçek Ekonomileri, Dışsal Ekonomiler, Alan Ekonomileri ve Öğrenme Eğrisi', 'İçsel ölçek ekonomileri/disekonomileri (LAC üzerinde hareket), dışsal ekonomiler (LAC\'nin kayması), alan/kapsam ekonomileri (çoklu ürün) ve öğrenme eğrisi.', '8.6, 9.5', 'Orta', 35, 'AUZEF 7. Hafta | BH Böl. 11'],

  [64, 4, 'Faz 4: Piyasalar ve Refah', 10, 'Tam Rekabet Piyasası', '10.1', 'Piyasa Yapılarının Sınıflandırılması ve Tam Rekabetin Varsayımları', 'Atomize piyasa (çok alıcı-satıcı), homojen mal, tam bilgi, serbest giriş-çıkış ve firmanın \'fiyat alıcı\' (price taker) konumu.', '5.1', 'Başlangıç', 25, 'AUZEF 8. Hafta | BH Böl. 12'],
  [65, 4, 'Faz 4: Piyasalar ve Refah', 10, 'Tam Rekabet Piyasası', '10.2', 'Tam Rekabetçi Firmanın Gelir Eğrileri: TR, AR ve MR', 'Yatay talep eğrisi (P = AR = MR = D, tam esnek), orijinden çıkan doğrusal TR eğrisi ve eğiminin piyasa fiyatına eşit olması.', '3.6, 10.1', 'Başlangıç', 25, 'AUZEF 8. Hafta | BH Böl. 12'],
  [66, 4, 'Faz 4: Piyasalar ve Refah', 10, 'Tam Rekabet Piyasası', '10.3', 'Kısa Dönem Firma Dengesi ve Kâr Maksimizasyonu Koşulları', 'Toplam yaklaşım (TR - TC farkı maks.) ve marjinal yaklaşım: 1. koşul P = MR = MC, 2. koşul MC eğrisinin yükseliyor (MR\'yi alttan kesiyor) olması.', '9.3, 10.2', 'Orta', 35, 'AUZEF 8. Hafta | BH Böl. 12'],
  [67, 4, 'Faz 4: Piyasalar ve Refah', 10, 'Tam Rekabet Piyasası', '10.4', 'Kısa Dönemde Kâr, Başabaş, Zarar ve Kapanma Noktası', 'Aşırı kâr (P > ATC), normal kâr/başabaş (P = min ATC), zararına üretim (min AVC < P < min ATC) ve üretimi durdurma/kapanma noktası (P = min AVC).', '10.3', 'Orta', 40, 'AUZEF 8. Hafta | BH Böl. 12'],
  [68, 4, 'Faz 4: Piyasalar ve Refah', 10, 'Tam Rekabet Piyasası', '10.5', 'Kısa Dönem Firma ve Endüstri Arz Eğrisinin Türetilmesi', 'MC eğrisinin AVC minimumunun üzerindeki kısmının firmanın kısa dönem arz eğrisi olması ve yatay toplamla piyasa arzı.', '4.1, 10.4', 'Orta', 30, 'AUZEF 8. Hafta | BH Böl. 12'],
  [69, 4, 'Faz 4: Piyasalar ve Refah', 10, 'Tam Rekabet Piyasası', '10.6', 'Uzun Dönem Tam Rekabet Dengesi ve Etkinlik Sonuçları', 'Serbest giriş-çıkış mekanizmasıyla aşırı kârların sıfırlanması: P = MR = LMC = min LAC = SMC = min SAC (hem üretim hem tahsis etkinliği).', '9.5, 10.4', 'Orta', 40, 'AUZEF 8. Hafta | BH Böl. 12'],
  [70, 4, 'Faz 4: Piyasalar ve Refah', 10, 'Tam Rekabet Piyasası', '10.7', 'Uzun Dönem Endüstri Arz Eğrisi: Sabit, Artan ve Azalan Maliyetler', 'Piyasa genişlerken dışsal ekonomilerin girdi fiyatlarına etkisiyle uzun dönem arz eğrisinin yatay, pozitif veya negatif eğimli çıkması.', '9.6, 10.6', 'İleri', 35, 'AUZEF 8. Hafta | BH Böl. 12'],

  [71, 4, 'Faz 4: Piyasalar ve Refah', 11, 'Monopol (Tekel) Piyasası', '11.1', 'Monopolün Tanımı, Giriş Engelleri ve Doğal Monopol', 'Tek satıcı, yakın ikamesiz mal; yasal engeller (patent, imtiyaz), kaynak tekeli ve ölçek ekonomilerinden doğan doğal monopol kavramı.', '9.6, 10.1', 'Başlangıç', 30, 'AUZEF 9. Hafta | BH Böl. 13'],
  [72, 4, 'Faz 4: Piyasalar ve Refah', 11, 'Monopol (Tekel) Piyasası', '11.2', 'Monopolcünün Gelir Eğrileri ve Amoroso-Robinson İlişkisi', 'Negatif eğimli talep (AR) altında MR\'nin AR\'nin iki katı dik olması; MR = P(1 - 1/|ed|) formülü ve monopolcünün daima esnek (|ed|>1) bölgede üretmesi.', '3.7, 10.2, 11.1', 'Orta', 40, 'AUZEF 9. Hafta | BH Böl. 13'],
  [73, 4, 'Faz 4: Piyasalar ve Refah', 11, 'Monopol (Tekel) Piyasası', '11.3', 'Monopolde Kısa ve Uzun Dönem Dengesi (Arz Eğrisi Yokluğu)', 'MR = MC ile denge miktarı, talep eğrisinden fiyat okuma; uzun dönemde aşırı kârın sürmesi ve monopolde neden arz eğrisi bulunmadığının ispatı.', '10.3, 11.2', 'Orta', 40, 'AUZEF 9. Hafta | BH Böl. 13'],
  [74, 4, 'Faz 4: Piyasalar ve Refah', 11, 'Monopol (Tekel) Piyasası', '11.4', 'Monopol Gücünün Ölçülmesi: Lerner Endeksi ve Çok Tesisli Monopol', 'Lerner Endeksi L = (P - MC)/P = 1/|ed|; çok tesisli monopolde MR = MC1 = MC2 kuralı ve hasılat maksimizasyonu (Baumol) farkı.', '11.2, 11.3', 'İleri', 35, 'AUZEF 9. Hafta | BH Böl. 13'],
  [75, 4, 'Faz 4: Piyasalar ve Refah', 11, 'Monopol (Tekel) Piyasası', '11.5', 'Fiyat Farklılaştırması (1., 2. ve 3. Derece)', 'Fiyat farklılaştırmasının koşulları (arbitrajın önlenmesi, farklı esneklikler); tam (1.), blok/tarife (2.) ve piyasa bölümleme (3. derece: inelastik piyasada yüksek fiyat).', '11.2, 11.3', 'İleri', 45, 'AUZEF 9. Hafta | BH Böl. 13'],
  [76, 4, 'Faz 4: Piyasalar ve Refah', 11, 'Monopol (Tekel) Piyasası', '11.6', 'Monopol – Tam Rekabet Karşılaştırması ve Monopolün Düzenlenmesi', 'Daha yüksek fiyat, daha düşük çıktı, Harberger sosyal refah (dara) kaybı, X-etkinsizliği; marjinal maliyet (P=MC) ve ortalama maliyet (P=AC) fiyatlaması.', '5.5, 10.6, 11.3', 'İleri', 40, 'AUZEF 9. Hafta | BH Böl. 13'],

  [77, 4, 'Faz 4: Piyasalar ve Refah', 12, 'Monopolcü Rekabet ve Oligopol Piyasaları', '12.1', 'Monopolcü (Tekelci) Rekabet: Özellikler ve Mal Farklılaştırması', 'Çok sayıda firma, serbest giriş-çıkış, yakın ikame ama farklılaştırılmış ürün (marka, ambalaj, konum) ve reklam/fiyat dışı rekabet.', '10.1, 11.1', 'Başlangıç', 25, 'AUZEF 10. Hafta | BH Böl. 14'],
  [78, 4, 'Faz 4: Piyasalar ve Refah', 12, 'Monopolcü Rekabet ve Oligopol Piyasaları', '12.2', 'Monopolcü Rekabette Kısa ve Uzun Dönem Dengesi (Eksik Kapasite)', 'Kısa dönemde kâr/zarar olasılığı; uzun dönemde girişlerle talep eğrisinin LAC\'nin azalan kısmına teğet olması, normal kâr ve eksik kapasite (excess capacity) teoremi.', '10.6, 11.3, 12.1', 'Orta', 40, 'AUZEF 10. Hafta | BH Böl. 14'],
  [79, 4, 'Faz 4: Piyasalar ve Refah', 12, 'Monopolcü Rekabet ve Oligopol Piyasaları', '12.3', 'Oligopol Piyasası: Temel Özellikler ve Yoğunlaşma Ölçütleri', 'Az sayıda büyük firma, karşılıklı bağımlılık (stratejik etkileşim), yüksek giriş engelleri; CR4 yoğunlaşma oranı ve Herfindahl-Hirschman Endeksi (HHI).', '11.1, 12.1', 'Başlangıç', 30, 'AUZEF 11. Hafta | BH Böl. 14'],
  [80, 4, 'Faz 4: Piyasalar ve Refah', 12, 'Monopolcü Rekabet ve Oligopol Piyasaları', '12.4', 'Anlaşmasız Oligopol: Cournot ve Stackelberg (Miktar) Modelleri', 'Cournot düopolünde tepki (reaksiyon) fonksiyonları ve eşanlı miktar rekabeti (1/3 - 1/3 kuralı); Stackelberg modelinde lider-takipçi avantajı.', '11.3, 12.3', 'İleri', 45, 'AUZEF 11. Hafta | BH Böl. 14'],
  [81, 4, 'Faz 4: Piyasalar ve Refah', 12, 'Monopolcü Rekabet ve Oligopol Piyasaları', '12.5', 'Anlaşmasız Oligopol: Bertrand (Fiyat) ve Sweezy (Dirsekli Talep)', 'Bertrand fiyat savaşları ve tam rekabet sonucuna (P=MC) yakınsama; Sweezy dirsekli talep eğrisinde fiyat katılığı ve kesintili MR eğrisi.', '12.3, 12.4', 'İleri', 40, 'AUZEF 11. Hafta | BH Böl. 14'],
  [82, 4, 'Faz 4: Piyasalar ve Refah', 12, 'Monopolcü Rekabet ve Oligopol Piyasaları', '12.6', 'Anlaşmalı Oligopol: Kartel ve Fiyat Liderliği Modelleri', 'Açık anlaşma (kartel: ortak monopol kârı maksimizasyonu ve kota hilesi eğilimi) ile örtük anlaşma (düşük maliyetli, baskın ve barometrik firma liderliği).', '11.4, 12.3', 'Orta', 35, 'AUZEF 11. Hafta | BH Böl. 14'],
  [83, 4, 'Faz 4: Piyasalar ve Refah', 12, 'Monopolcü Rekabet ve Oligopol Piyasaları', '12.7', 'Oyun Teorisi Temelleri: Baskın Strateji, Nash Dengesi ve Tutuklular İkilemi', 'Ödeme matrisi okuma, baskın strateji bulma, Nash dengesi tanımı ve Tutuklular İkilemi üzerinden oligopolde anlaşmaların neden bozulduğu.', '12.3, 12.6', 'İleri', 40, 'AUZEF 11. Hafta | BH Böl. 14'],

  [84, 4, 'Faz 4: Piyasalar ve Refah', 13, 'Üretim Faktörleri Piyasaları', '13.1', 'Faktör Piyasalarının Niteliği ve Türev Talep Kavramı', 'Faktör talebinin mal talebinden türemesi (türev talep), Marjinal Fiziki Ürün (MPP), Marjinal Ürün Değeri (VMP) ve Marjinal Hasıla Ürünü (MRP) farkı.', '8.2, 10.2, 11.2', 'Orta', 35, 'AUZEF 12. Hafta | BH Böl. 15'],
  [85, 4, 'Faz 4: Piyasalar ve Refah', 13, 'Üretim Faktörleri Piyasaları', '13.2', 'Tam Rekabetçi ve Eksik Rekabetçi Mal Piyasalarında Faktör Talebi', 'Mal piyasası tam rekabetse VMP = MRP = P·MPL; monopolse MRP = MR·MPL < VMP (monopolcü faktör istihdamını kısar -> tekelci sömürü).', '13.1', 'Orta', 35, 'AUZEF 12. Hafta | BH Böl. 15'],
  [86, 4, 'Faz 4: Piyasalar ve Refah', 13, 'Üretim Faktörleri Piyasaları', '13.3', 'Emek Arzı ve Geriye Bükülen Emek Arzı Eğrisi', 'Boş zaman – gelir tercihi; ücret artınca ikame etkisi (daha çok çalışma) vs gelir etkisi (daha çok boş zaman) ve yüksek ücrette geriye bükülme.', '4.3, 7.3', 'Orta', 35, 'AUZEF 12. Hafta | BH Böl. 15'],
  [87, 4, 'Faz 4: Piyasalar ve Refah', 13, 'Üretim Faktörleri Piyasaları', '13.4', 'Tam Rekabetçi Faktör Piyasası ve Monopson (Tek Alıcı) Dengesi', 'Tam rekabette w = MRP dengesi; monopsoncu firmanın artan marjinal faktör maliyeti (MFC > w), monopsoncu sömürü ve asgari ücretin istihdamı artırabilmesi.', '11.3, 13.2, 13.3', 'İleri', 40, 'AUZEF 12. Hafta | BH Böl. 15'],
  [88, 4, 'Faz 4: Piyasalar ve Refah', 13, 'Üretim Faktörleri Piyasaları', '13.5', 'Toprak (Rant), Transfer Kazancı, Yarı Rant ve Sermaye (Faiz)', 'Sabit arzlı toprakta saf ekonomik rant, transfer kazancı (fırsat maliyeti) vs ekonomik rant ayrımı, kısa dönem yarı rant (quasi-rent) ve sermaye-faiz dengesi.', '2.7, 4.3, 13.1', 'Orta', 35, 'AUZEF 12. Hafta | BH Böl. 15'],

  [89, 4, 'Faz 4: Piyasalar ve Refah', 14, 'Genel Denge Analizi ve Piyasa Başarısızlıkları', '14.1', 'Kısmi Denge (Marshall) ve Genel Denge (Walras) Yaklaşımları', 'Tek piyasa analizi ile tüm piyasaların eşanlı etkileşimi arasındaki fark; Walras Yasası (n-1 piyasa dengedeyse n. piyasa da dengededir).', '2.4, 5.1', 'Orta', 30, 'AUZEF 13. Hafta | BH Böl. 16'],
  [90, 4, 'Faz 4: Piyasalar ve Refah', 14, 'Genel Denge Analizi ve Piyasa Başarısızlıkları', '14.2', 'Edgeworth Kutusu ile Mübadelede Etkinlik ve Sözleşme Eğrisi', 'İki tüketici-iki mal değişim kutusu, kayıtsızlık eğrilerinin teğetliği (MRSA = MRSB), tüketim sözleşme eğrisi ve Pareto iyileştirmesi.', '6.3, 6.4, 14.1', 'İleri', 45, 'AUZEF 13. Hafta | BH Böl. 16'],
  [91, 4, 'Faz 4: Piyasalar ve Refah', 14, 'Genel Denge Analizi ve Piyasa Başarısızlıkları', '14.3', 'Üretimde Etkinlik, Tahsis Etkinliği ve Refah İktisadının Teoremleri', 'Üretim sözleşme eğrisi (MRTSX = MRTSY) -> ÜOE türetimi; genel denge altın koşulu (MRS = MRT = Px/Py); 1. ve 2. Refah Teoremleri, Pareto etkinliği vs gelir adaleti.', '2.8, 8.4, 14.2', 'İleri', 45, 'AUZEF 13. Hafta | BH Böl. 16'],
  [92, 4, 'Faz 4: Piyasalar ve Refah', 14, 'Genel Denge Analizi ve Piyasa Başarısızlıkları', '14.4', 'Piyasa Başarısızlıklarına Giriş ve Dışsallıklar', 'Pozitif ve negatif (üretim/tüketim) dışsallıklar, özel maliyet vs sosyal maliyet ayrışması; Pigou vergi/sübvansiyonu ve Coase Teoremi (mülkiyet hakları).', '5.7, 14.3', 'Orta', 40, 'AUZEF 14. Hafta | BH Böl. 16'],
  [93, 4, 'Faz 4: Piyasalar ve Refah', 14, 'Genel Denge Analizi ve Piyasa Başarısızlıkları', '14.5', 'Kamusal Mallar, Ortak Kaynaklar ve Bedavacılık Sorunu', 'Tüketimde rekabet ve dışlanabilirlik ekseninde 4 mal türü (özel, tam kamusal, kulüp, ortak kaynak); bedavacılık (free-rider), Lindahl dengesi ve ortakların trajedisi.', '1.3, 3.3, 14.4', 'Orta', 35, 'AUZEF 14. Hafta | BH Böl. 16'],
  [94, 4, 'Faz 4: Piyasalar ve Refah', 14, 'Genel Denge Analizi ve Piyasa Başarısızlıkları', '14.6', 'Asimetrik Bilgi: Ters Seçim, Ahlaki Tehlike ve Çözüm Yolları', 'Sözleşme öncesi bilgi eksikliği (Ters Seçim / Akerlof Limon Piyasası) ve sözleşme sonrası davranış değişikliği (Ahlaki Tehlike); sinyalleme (Spence) ve eleme (screening).', '10.1, 14.4', 'Orta', 35, 'AUZEF 14. Hafta | BH Böl. 16'],
  [95, 4, 'Faz 4: Piyasalar ve Refah', 14, 'Genel Denge Analizi ve Piyasa Başarısızlıkları', '14.7', 'Eksik Rekabet ve Doğal Tekel Kaynaklı Başarısızlıklar (Genel Sentez)', 'Monopol ve oligopollerin Pareto koşulunu (P = MC) nasıl bozduğu, düzenleyici kurumların rolü ve mikro iktisat müfredatının bütüncül özeti.', '11.6, 12.3, 14.3', 'Orta', 30, 'AUZEF 14. Hafta | BH Böl. 16'],
];

function parsePrerequisites(raw: string): string[] {
  const cleaned = raw.trim();
  if (!cleaned || cleaned.toLowerCase() === 'yok' || cleaned === '-') return [];
  return cleaned
    .split(/[,;]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function summarizeSourceRefs(refs: string[]): string {
  const unique = Array.from(new Set(refs.map((r) => r.trim()).filter(Boolean)));
  if (unique.length <= 2) return unique.join(' · ');
  return `${unique[0]} … ${unique[unique.length - 1]}`;
}

function buildCurriculumData(): {
  topics: TopicDefinition[];
  subtopics: SubtopicDefinition[];
} {
  const unitBuckets = new Map<
    number,
    {
      unitNo: number;
      unitTitle: string;
      phase: string;
      phaseOrder: number;
      rows: RawCurriculumRow[];
    }
  >();

  for (const row of RAW_MIKRO_CURRICULUM_ROWS) {
    const [, phaseOrder, phase, unitNo, unitTitle] = row;
    const existing = unitBuckets.get(unitNo);
    if (existing) {
      existing.rows.push(row);
    } else {
      unitBuckets.set(unitNo, {
        unitNo,
        unitTitle,
        phase,
        phaseOrder,
        rows: [row],
      });
    }
  }

  const topics: TopicDefinition[] = [];
  const subtopics: SubtopicDefinition[] = [];

  const sortedUnits = Array.from(unitBuckets.values()).sort((a, b) => a.unitNo - b.unitNo);
  for (const unit of sortedUnits) {
    const topicId = `mikro-u${unit.unitNo}`;
    const totalMinutes = unit.rows.reduce((sum, r) => sum + r[10], 0);
    const sourceRef = summarizeSourceRefs(unit.rows.map((r) => r[11]));
    const firstFewTitles = unit.rows
      .slice(0, 3)
      .map((r) => r[6])
      .join(' · ');
    const subtitle =
      unit.rows.length > 3
        ? `${firstFewTitles} (+${unit.rows.length - 3} alt konu)`
        : firstFewTitles;

    topics.push({
      id: topicId,
      subjectId: 'mikro',
      order: unit.unitNo,
      title: unit.unitTitle,
      subtitle,
      estimatedMinutes: totalMinutes,
      phase: unit.phase,
      phaseOrder: unit.phaseOrder,
      sourceRef,
    });

    unit.rows.forEach((row, idx) => {
      const [, , phase, , , code, subTitle, objectives, prereqRaw, diffLabel, minutes, srcRef] = row;
      const codeParts = code.split('.');
      const subOrder =
        codeParts.length === 2 && Number.isFinite(Number(codeParts[1]))
          ? Number(codeParts[1])
          : idx + 1;
      const subId = `${topicId}-k${subOrder}`;

      subtopics.push({
        id: subId,
        subjectId: 'mikro',
        topicId,
        order: subOrder,
        code,
        phase,
        title: subTitle,
        subtitle: objectives,
        learningObjectives: objectives,
        prerequisites: parsePrerequisites(prereqRaw),
        difficultyLabel: diffLabel,
        estimatedMinutes: minutes,
        sourceRef: srcRef,
      });
    });
  }

  return { topics, subtopics };
}

const built = buildCurriculumData();

export const MIKRO_CURRICULUM_TOPICS: TopicDefinition[] = built.topics;
export const MIKRO_CURRICULUM_SUBTOPICS: SubtopicDefinition[] = built.subtopics;

/**
 * Eski 3 üniteli başlangıç sorularının yeni 14 üniteli resmi müfredattaki tam karşılıkları.
 * Yönetici tek tıkla yeni müfredatı uyguladığında mevcut örnek sorular otomatik doğru konuya yerleşir.
 */
export const SEED_QUESTION_CURRICULUM_MAP: Record<
  string,
  { topicId: string; subtopicId: string }
> = {
  'mikro-0001': { topicId: 'mikro-u6', subtopicId: 'mikro-u6-k6' },
  'mikro-0002': { topicId: 'mikro-u6', subtopicId: 'mikro-u6-k7' },
  'mikro-0003': { topicId: 'mikro-u7', subtopicId: 'mikro-u7-k3' },
  'mikro-0004': { topicId: 'mikro-u6', subtopicId: 'mikro-u6-k5' },
  'mikro-0005': { topicId: 'mikro-u3', subtopicId: 'mikro-u3-k7' },
  'mikro-0006': { topicId: 'mikro-u3', subtopicId: 'mikro-u3-k8' },
  'mikro-0007': { topicId: 'mikro-u5', subtopicId: 'mikro-u5-k7' },
  'mikro-0008': { topicId: 'mikro-u5', subtopicId: 'mikro-u5-k4' },
  'mikro-0009': { topicId: 'mikro-u10', subtopicId: 'mikro-u10-k4' },
  'mikro-0010': { topicId: 'mikro-u10', subtopicId: 'mikro-u10-k4' },
  'mikro-0011': { topicId: 'mikro-u8', subtopicId: 'mikro-u8-k3' },
  'mikro-0012': { topicId: 'mikro-u9', subtopicId: 'mikro-u9-k3' },
};
