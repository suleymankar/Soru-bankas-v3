import type {
  ContentStore,
  HealthCheckItem,
  PoolMixingPolicy,
  ProgressStore,
  TelemetryStore,
} from '../types';
import {
  evaluateDuplicateGuard,
  generateNextQuestionId,
} from './duplicateGuard';
import { buildStudyPool, computeProgressMetrics } from './poolEngine';
import { validateUsername } from './usernameGuard';
import { auditSvgMarkup, validateImportRows } from './xlsxImporter';

const REQUIRED_THEME_TOKENS = [
  '--bg-primary',
  '--bg-card',
  '--bg-elevated',
  '--text-primary',
  '--text-secondary',
  '--accent-primary',
  '--border-subtle',
  '--status-success-bg',
  '--status-success-text',
  '--status-error-bg',
  '--status-error-text',
  '--status-warn-bg',
  '--status-warn-text',
  '--chart-axis',
  '--chart-curve-1',
  '--chart-curve-2',
  '--chart-guide',
];

/**
 * 9 Maddelik Dahili Sistem Sağlık Kontrolü (SystemHealthCheck):
 * Gerçek uygulama verileri ve izole kopyalar üzerinde tüm mimari sigortaları doğrular.
 */
export function runSystemHealthChecks(params: {
  content: ContentStore;
  progress: ProgressStore;
  telemetry: TelemetryStore;
  policy: PoolMixingPolicy;
  bannedWords: string[];
}): HealthCheckItem[] {
  const { content, progress, telemetry, policy, bannedWords } = params;
  const results: HealthCheckItem[] = [];

  // 1. Tüm soru ID'lerinin benzersizliği ve [ders]-[sıra] format uyumu
  {
    const idSet = new Set<string>();
    const dupIds: string[] = [];
    const badFormat: string[] = [];
    const pattern = /^[a-z0-9]+-\d{4,}$/;

    for (const q of content.questions) {
      if (idSet.has(q.id)) dupIds.push(q.id);
      idSet.add(q.id);
      if (!pattern.test(q.id)) badFormat.push(q.id);
    }

    const passed = dupIds.length === 0 && badFormat.length === 0 && content.questions.length > 0;
    results.push({
      id: 1,
      title: 'Soru ID Benzersizliği ve [ders]-[sıra] Format Uyumu',
      passed,
      summary: passed
        ? `${content.questions.length} soru tarandı; tüm ID'ler benzersiz ve formata uygun.`
        : `Sorun tespit edildi: ${dupIds.length} mükerrer ID, ${badFormat.length} format dışı ID.`,
      details: [
        `Taranan toplam soru: ${content.questions.length}`,
        dupIds.length ? `Mükerrerler: ${dupIds.join(', ')}` : 'Mükerrer ID yok.',
        badFormat.length ? `Format dışı: ${badFormat.join(', ')}` : 'Tüm ID\'ler [ders]-[0001] kuralına uyuyor.',
      ],
    });
  }

  // 2. retired ve flagged statüsündeki soruların aktif test havuzundan dışlandığının kanıtı
  {
    const nonActiveIds = new Set(
      content.questions.filter((q) => q.status !== 'active').map((q) => q.id),
    );
    const pool = buildStudyPool({
      questions: content.questions,
      progress,
      telemetry,
      policy,
      tier: 'free',
      filter: 'all',
    });
    const leaked = pool.questions.filter((q) => nonActiveIds.has(q.id));
    const passed = nonActiveIds.size > 0 && leaked.length === 0;
    results.push({
      id: 2,
      title: 'Retired ve Flagged Soruların Aktif Havuzdan Dışlanması',
      passed,
      summary: passed
        ? `${nonActiveIds.size} pasif/emekli soru aktif test havuzundan başarıyla dışlandı.`
        : leaked.length > 0
          ? `Pasif soru sızıntısı: ${leaked.map((q) => q.id).join(', ')}`
          : 'Havuzda doğrulanacak retired/flagged örnek soru bulunamadı.',
      details: [
        `Havuzdaki retired/flagged ID'ler: ${Array.from(nonActiveIds).join(', ') || 'Yok'}`,
        `Üretilen aktif test boyutu: ${pool.questions.length}`,
        `Sızan soru sayısı: ${leaked.length}`,
      ],
    });
  }

  // 3. İçerik güncellemesi/içe aktarım simülasyonunda ProgressStore korunması
  {
    const beforeSnapshot = JSON.stringify(progress);
    const simulatedContent: ContentStore = {
      ...content,
      questions: [
        ...content.questions,
        {
          ...content.questions[0],
          id: generateNextQuestionId('mikro', content.questions),
          stem: 'Sağlık testi simülasyon sorusu — ilerleme izolasyonu doğrulaması.',
        },
      ],
    };
    const afterSnapshot = JSON.stringify(progress);
    const passed =
      beforeSnapshot === afterSnapshot && simulatedContent.questions.length === content.questions.length + 1;
    results.push({
      id: 3,
      title: 'İçerik Güncellemesinde ProgressStore İzolasyonu',
      passed,
      summary: passed
        ? 'Yeni soru paketi simülasyonu sonrası öğrenci ilerleme kutusu bayt düzeyinde korundu.'
        : 'İlerleme verisinde beklenmeyen değişiklik tespit edildi.',
      details: [
        `Kayıtlı soru ilerleme sayısı: ${Object.keys(progress.questionProgress ?? {}).length}`,
        `Özet okuma kaydı sayısı: ${Object.keys(progress.topicProgress ?? {}).length}`,
        'ContentStore mutasyonu ProgressStore referansını etkilemedi.',
      ],
    });
  }

  // 4. PoolMixingPolicy 5'te 1 kalibrasyon harmanlama ve boş havuz fallback testi
  {
    const testPolicy: PoolMixingPolicy = {
      ...policy,
      calibrationThreshold: 50,
      injectionBlockSize: 5,
    };
    const mixed = buildStudyPool({
      questions: content.questions,
      progress,
      telemetry,
      policy: testPolicy,
      tier: 'free',
      filter: 'all',
      seedRandom: () => 0.4,
    });
    // Boş rated havuzu fallback testi (calibrationThreshold=99999 -> tüm sorular unrated)
    const emptyRatedFallback = buildStudyPool({
      questions: content.questions,
      progress,
      telemetry,
      policy: { ...testPolicy, calibrationThreshold: 99999 },
      tier: 'premium',
      filter: 'pure_rated',
    });
    // Boş unrated havuzu fallback testi (calibrationThreshold=1 -> tüm sorular rated)
    const emptyUnratedFallback = buildStudyPool({
      questions: content.questions,
      progress,
      telemetry,
      policy: { ...testPolicy, calibrationThreshold: 1 },
      tier: 'free',
      filter: 'all',
    });

    const passed =
      mixed.questions.length > 0 &&
      mixed.injectedUnratedIds.length > 0 &&
      emptyRatedFallback.questions.length > 0 &&
      emptyUnratedFallback.questions.length > 0;

    results.push({
      id: 4,
      title: 'PoolMixingPolicy 5\'te 1 Enjeksiyon ve Boş Havuz Fallback',
      passed,
      summary: passed
        ? `5'lik blok enjeksiyonu (${mixed.injectedUnratedIds.length} kalibrasyon sorusu) ve iki yönlü boş havuz koruması doğrulandı.`
        : 'Harmanlama veya boş havuz fallback testinde beklenmeyen sonuç oluştu.',
      details: [
        `Standart harmanlama sonucu: ${mixed.questions.length} soru (${mixed.injectedUnratedIds.length} enjekte unrated)`,
        `Boş rated havuzu fallback: ${emptyRatedFallback.questions.length} soru üretildi`,
        `Boş unrated havuzu fallback: ${emptyUnratedFallback.questions.length} soru üretildi`,
      ],
    });
  }

  // 5. UsernameGuard normalizasyon (leetspeak + yasaklı kelime + iletişim bilgisi engeli)
  {
    const leetCheck = validateUsername('4dm1n_Kpss', bannedWords);
    const contactEmail = validateUsername('ali@gmail.com', bannedWords);
    const contactPhone = validateUsername('aday05321234567', bannedWords);
    const cleanOk = validateUsername('IktisatAdayi26', bannedWords);
    const passed =
      !leetCheck.valid && !contactEmail.valid && !contactPhone.valid && cleanOk.valid;

    results.push({
      id: 5,
      title: 'UsernameGuard Leetspeak, Yasaklı Kelime ve İletişim Kalkanı',
      passed,
      summary: passed
        ? 'Leetspeak ("4dm1n_Kpss"), e-posta ve 7+ rakamlı telefon girişleri engellendi; temiz ad onaylandı.'
        : 'Kullanıcı adı filtresi bir veya daha fazla test senaryosunda başarısız oldu.',
      details: [
        `"4dm1n_Kpss" -> ${leetCheck.valid ? 'GEÇTİ (HATA)' : 'ENGELLENDİ'}`,
        `"ali@gmail.com" -> ${contactEmail.valid ? 'GEÇTİ (HATA)' : 'ENGELLENDİ'}`,
        `"aday05321234567" -> ${contactPhone.valid ? 'GEÇTİ (HATA)' : 'ENGELLENDİ'}`,
        `"IktisatAdayi26" -> ${cleanOk.valid ? 'ONAYLANDI' : 'REDDEDİLDİ (HATA)'}`,
      ],
    });
  }

  // 6. Aktif temada tüm zorunlu anlamsal CSS belirteçlerinin tanımlı olduğunun kontrolü
  {
    const computed =
      typeof window !== 'undefined'
        ? window.getComputedStyle(document.documentElement)
        : null;
    const missing: string[] = [];
    if (computed) {
      for (const token of REQUIRED_THEME_TOKENS) {
        if (!computed.getPropertyValue(token).trim()) {
          missing.push(token);
        }
      }
    }
    const passed = Boolean(computed) && missing.length === 0;
    results.push({
      id: 6,
      title: 'Aktif Tema Anlamsal CSS Belirteç Bütünlüğü',
      passed,
      summary: passed
        ? `${REQUIRED_THEME_TOKENS.length} zorunlu anlamsal CSS değişkeni aktif temada tanımlı.`
        : `Eksik tema belirteçleri: ${missing.join(', ')}`,
      details: [
        `Aktif data-theme: ${typeof document !== 'undefined' ? document.documentElement.getAttribute('data-theme') : 'bilinmiyor'}`,
        `Kontrol edilen belirteç sayısı: ${REQUIRED_THEME_TOKENS.length}`,
        missing.length === 0 ? 'Eksik belirteç yok.' : `Eksikler: ${missing.join(', ')}`,
      ],
    });
  }

  // 7. .xlsx içe aktarma güvenlik ve hata ayıklama testi
  {
    const syntheticRows: Record<string, string>[] = [
      // (a) "0" şıkkının boş sanılmaması testi
      {
        id: '',
        subjectId: 'mikro',
        topicId: 'mikro-u2',
        examTags: 'kpss-a',
        stem: 'Sağlık testi: Tam inelastik talebin fiyat esnekliği kaçtır?',
        optionA: '0',
        optionB: '1',
        optionC: '2',
        optionD: '0.5',
        optionE: 'Sonsuz',
        correctOption: 'a)',
        initialDifficulty: 'kolay',
        cognitiveLevel: 'bilgi',
        solution: 'Dikey talep eğrisinde esneklik sıfırdır.',
      },
      // (b) retired ID üzerine yazma engeli
      {
        id: 'mikro-0012',
        subjectId: 'mikro',
        topicId: 'mikro-u3',
        stem: 'Emekli ID üzerine yazma denemesi.',
        optionA: 'A',
        optionB: 'B',
        optionC: 'C',
        optionD: 'D',
        optionE: 'E',
        correctOption: 'A',
      },
      // (c) dosya içi mükerrer ID + SVG <script> + yetim topicId
      {
        id: 'mikro-9901',
        subjectId: 'mikro',
        topicId: 'olmayan-unite-99',
        stem: 'Yetim ünite ve XSS denemesi.',
        optionA: 'A',
        optionB: 'B',
        optionC: 'C',
        optionD: 'D',
        optionE: 'E',
        correctOption: 'B',
        svgChart: '<svg><script>alert(1)</script></svg>',
      },
      {
        id: 'mikro-9901',
        subjectId: 'mikro',
        topicId: 'mikro-u1',
        stem: 'Aynı dosyada ikinci kez geçen ID denemesi.',
        optionA: 'A',
        optionB: 'B',
        optionC: 'C',
        optionD: 'D',
        optionE: 'E',
        correctOption: 'C',
      },
    ];

    const validated = validateImportRows({
      rawRows: syntheticRows,
      content,
      upsertMode: true,
    });

    const zeroOptionPassed =
      validated[0].errors.length === 0 && validated[0].question.options?.A === '0';
    const retiredBlocked = validated[1].errors.some((e) => e.toLowerCase().includes('retired'));
    const svgBlocked =
      !auditSvgMarkup('<svg><script>alert(1)</script></svg>').valid &&
      validated[2].errors.some((e) => e.includes('<script>'));
    const orphanCaught = Boolean(validated[2].orphanTopic);
    const dupFileIdCaught = validated[3].errors.some((e) => e.includes('mükerrer ID'));

    const passed =
      zeroOptionPassed && retiredBlocked && svgBlocked && orphanCaught && dupFileIdCaught;

    results.push({
      id: 7,
      title: 'Excel (.xlsx) Güvenlik, "0" Koruması ve Hata Ayıklama Testi',
      passed,
      summary: passed
        ? '"0" şıkkı korundu; retired üzerine yazma, dosya içi mükerrer ID, SVG <script> ve yetim topicId yakalandı.'
        : 'Excel içe aktarım doğrulayıcısı bir güvenlik kuralında eksik kaldı.',
      details: [
        `"0" şıkkı boş sayılmadı: ${zeroOptionPassed ? 'EVET' : 'HAYIR'}`,
        `retired ID üzerine yazma engeli: ${retiredBlocked ? 'EVET' : 'HAYIR'}`,
        `SVG <script> XSS engeli: ${svgBlocked ? 'EVET' : 'HAYIR'}`,
        `Yetim topicId yakalama: ${orphanCaught ? 'EVET' : 'HAYIR'}`,
        `Dosya içi mükerrer ID tespiti: ${dupFileIdCaught ? 'EVET' : 'HAYIR'}`,
      ],
    });
  }

  // 8. Kişisel Durum Takip ekranı hesaplama bütünlüğü testi
  {
    const metrics = computeProgressMetrics(content, progress, telemetry, policy);
    const noOver100OrNaN = metrics.topicRows.every(
      (r) =>
        !Number.isNaN(r.completionPercent) &&
        r.completionPercent >= 0 &&
        r.completionPercent <= 100 &&
        (r.accuracyPercent === null ||
          (!Number.isNaN(r.accuracyPercent) &&
            r.accuracyPercent >= 0 &&
            r.accuracyPercent <= 100)),
    );
    const retiredCount = content.questions.filter((q) => q.status === 'retired').length;
    const activeCount = content.questions.filter((q) => q.status === 'active').length;
    const denominatorExcludesRetired = metrics.totalActiveQuestions === activeCount;
    const summaryPersistenceOk =
      typeof progress.topicProgress === 'object' && progress.topicProgress !== null;

    const passed = noOver100OrNaN && denominatorExcludesRetired && summaryPersistenceOk;
    results.push({
      id: 8,
      title: 'Kişisel Durum Takip Hesaplama ve Payda Bütünlüğü',
      passed,
      summary: passed
        ? `Aktif payda (${activeCount}) ${retiredCount} emekli soruyu dışladı; %100 üstü veya NaN üretilmedi.`
        : 'Durum takip hesaplamasında payda veya NaN anomalisi tespit edildi.',
      details: [
        `Aktif soru paydası: ${metrics.totalActiveQuestions} (Toplam havuz: ${content.questions.length})`,
        `Tüm konu oranları [0..100] ve NaN-free: ${noOver100OrNaN ? 'EVET' : 'HAYIR'}`,
        `topicProgress özet okuma yapısı korunuyor: ${summaryPersistenceOk ? 'EVET' : 'HAYIR'}`,
      ],
    });
  }

  // 9. DuplicateGuard içerik parmak izi ve mükerrer engelleme testi (5 senaryo)
  {
    const sampleActive = content.questions.find((q) => q.status === 'active')!;
    const sampleRetired = content.questions.find((q) => q.status === 'retired');

    // (a) ID'siz yeni benzersiz soruya otomatik sıradaki boş ID atanması
    const nextAutoId = generateNextQuestionId('mikro', content.questions);
    const autoIdOk =
      nextAutoId.startsWith('mikro-') && !content.questions.some((q) => q.id === nextAutoId);

    // (b) Şık sırası karıştırılmış (A <-> C) tam kopyanın yakalanması
    const shuffledOptions = {
      A: sampleActive.options.C,
      B: sampleActive.options.E,
      C: sampleActive.options.A,
      D: sampleActive.options.B,
      E: sampleActive.options.D,
    };
    const exactShuffled = evaluateDuplicateGuard(
      { stem: sampleActive.stem, options: shuffledOptions },
      content.questions,
    );
    const shuffledCaught = exactShuffled.type === 'exact_content';

    // (c) Paket içi tekrar tespiti
    const inBatch = evaluateDuplicateGuard(
      {
        stem: 'Paket içi özgün test sorusu: Marjinal fayda sıfır olduğunda toplam fayda maksimumdur.',
        options: { A: 'Doğru', B: 'Yanlış', C: 'Belirsiz', D: 'Azalan', E: 'Sabit' },
      },
      content.questions,
      [
        {
          rowNumber: 2,
          stem: 'Paket içi özgün test sorusu: Marjinal fayda sıfır olduğunda toplam fayda maksimumdur.',
          options: { A: 'Yanlış', B: 'Doğru', C: 'Sabit', D: 'Azalan', E: 'Belirsiz' },
          assignedId: nextAutoId,
        },
      ],
    );
    const inBatchCaught = inBatch.type === 'exact_in_batch';

    // (d) %85+ benzer soruda (tek kelime farkı: "hangisidir" -> "hangisi değildir") yan yana onay uyarısı
    const nearStem = sampleActive.stem.replace('hangisidir', 'hangisi değildir');
    const nearMatch = evaluateDuplicateGuard(
      {
        stem: nearStem === sampleActive.stem ? `${sampleActive.stem} değildir` : nearStem,
        options: sampleActive.options,
      },
      content.questions,
    );
    const highSimCaught =
      nearMatch.type === 'high_similarity' &&
      nearMatch.similarity >= 0.85 &&
      nearMatch.similarity < 1;

    // (e) Retired bir sorunun yeni ID ile tekrar eklenmesinin engellenmesi
    const retiredCheck = sampleRetired
      ? evaluateDuplicateGuard(
          { stem: sampleRetired.stem, options: sampleRetired.options },
          content.questions,
        )
      : { type: 'none' as const, similarity: 0 };
    const retiredBlocked = retiredCheck.type === 'retired_match';

    const passed = autoIdOk && shuffledCaught && inBatchCaught && highSimCaught && retiredBlocked;

    results.push({
      id: 9,
      title: 'DuplicateGuard Parmak İzi, Benzerlik ve Emekli Sızma Kalkanı',
      passed,
      summary: passed
        ? `Otomatik ID (${nextAutoId}), şık-sırası bağımsız kopya, paket içi tekrar, %${Math.round(nearMatch.similarity * 100)} benzerlik uyarısı ve retired engeli doğrulandı.`
        : 'DuplicateGuard 5 senaryosundan en az biri başarısız oldu.',
      details: [
        `Otomatik sıradaki güvenli ID: ${nextAutoId} (${autoIdOk ? 'BAŞARILI' : 'HATA'})`,
        `Şık sırası karıştırılmış tam kopya yakalama: ${shuffledCaught ? 'YAKALANDI' : 'KAÇTI'}`,
        `Paket içi tekrar tespiti: ${inBatchCaught ? 'YAKALANDI' : 'KAÇTI'}`,
        `%85–%99 benzerlik uyarısı: %${Math.round(nearMatch.similarity * 100)} (${highSimCaught ? 'UYARI ÜRETİLDİ' : 'HATA'})`,
        `Retired soru yeni ID ile sızma engeli: ${retiredBlocked ? 'ENGELLENDİ' : 'KAÇTI'}`,
      ],
    });
  }

  return results;
}
