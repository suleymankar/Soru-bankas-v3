---
id: T-2026-12-27-09
proje: soru-bankasi
hedef: antigravity
durum: bitti
oncelik: yuksek
kaynak_yolu: "projelerim/soru-bankasi"
cikti_yolu: "projelerim/soru-bankasi (ilgili toplu içe aktarım / mükerrerlik kontrol modülü)"
---

## Amaç

Akıllı Soru Bankası uygulamasında toplu soru güncelleme (Excel `.xlsx` / JSON içe aktarma) sırasında, mevcut soruların `stem` (soru metni) aynı kaldığı için mükerrerlik filtresine takılıp güncellemenin engellenmesi sorununu düzelt.

## Teknik Kapsam ve Beklenen Davranış

1. **Mevcut Durum / Sorun:** `v47` gibi denetlenmiş ve yalnızca `status` (`active` / `retired`) veya `solution` (kaynak/sayfa no ve denetim notu) alanları güncellenmiş dosyalar toplu yüklendiğinde, soru metni (`stem`) ve şıklar aynı olduğu için mükerrerlik filtresi kayıtları atlıyor veya reddediyor.
2. **İstenen Çözüm (Güvenli Güncelleme / Upsert Modu):**
   - Toplu içe aktarım ekranına/akışına **"Mevcut soruları güncelle (Upsert)"** seçeneği ekle (varsayılan koruma bozulmasın; kullanıcı açıkça güncelleme modunu seçtiğinde çalışsın).
   - Eşleştirme önceliği: `id` doluysa `id` ile; `id` boşsa mevcut normalleştirilmiş `stem` + şık karşılaştırmasıyla eşleştir.
   - Eşleşen sorularda **kullanıcı ilerleme verisini ve soru kimliğini koruyarak** (mevcut `id` değerini bozmadan / silip yeniden oluşturmadan) güncel alanları (`status`, `solution`, `hint`, `distractorA–E`, `svgChart`, `initialDifficulty`, `cognitiveLevel`, `examTags`, `topicId`, `subtopicId` vb.) üzerine yaz.
   - İçe aktarım öncesi/sonrası kısa özet göster: `Yeni eklenen`, `Güncellenen`, `Atlanan / Mükerrer`.
3. **Şema Uyumluluğu:** Orijinal 23 sütunlu `Sorular` şemasını kesinlikle bozma; ek sütun zorunluluğu getirme.

## Kurallar ve Sınırlar

- Öncelikli olarak bu kartı `T-2026-12-27-08` (Normal) kartından **önce** işle.
- Proje Defteri'nde tanımlı kurallara (`02 - Mimari ve Uygulama Planı` ve `AGENTS.md`) uy.
- Yalnızca toplu içe aktarım / mükerrerlik kontrolü ile ilgili modülde çalış; gereksiz refactor veya `/swarm` kullanma.
- Rutin/odaklı kod düzeltmesi olduğu için standart/hafif model (**Neon**) ile tek oturumda tamamla.
- Değişiklikten sonra ilgili test/build doğrulamasını yap; mevcut Firestore kullanıcı verilerini veya ilerlemelerini sıfırlayacak hiçbir işlem yapma.
- Belirsiz veya kritik bir mimari engel çıkarsa dur, not ekle ve `durum: onay_bekliyor` yap.
- İş bitince bu kartı `talimatlar/tamamlanan/` (veya `02_Ciktilar_ve_Arsiv/tamamlanan/`) klasörüne taşı ve `durum: bitti` yap.

## Sonuç Özeti
- **Değişen Dosyalar:**
  - `src/types/index.ts`: `ImportValidatedRow` arayüzüne `matchedBy?: 'id' | 'content'` alanı eklendi.
  - `src/core/xlsxImporter.ts`: `upsertMode` açıkken `id` doluysa `id`, `id` boşsa normalize edilmiş `stem` + şık parmak izi (`computeContentFingerprint`) üzerinden mevcut soruyu eşleştirme; mevcut `id`, `createdAt` ve boş bırakılan alanları koruma; `active` -> `retired` geçişine ve değişmeyen emekli satırların atlanmasına izin verirken emekli soruların çekirdek içeriğinin/statüsünün bozulmasını engelleme; `computeChangedFields` kapsamını `subjectId`, `svgChart` ve `distractorA–E` ile genişletme.
  - `src/modules/admin/AdminExcelImportPanel.tsx`: Varsayılan kapalı **"Mevcut soruları güncelle (Upsert)"** seçeneği etiketi netleştirildi; içe aktarım öncesi ve sonrası özetlere `Yeni eklenen`, `Güncellenen`, `Atlanan / Mükerrer` sayıları eklendi; JSON satır normalizasyonunda eksik alanların mevcut soruyu ezmemesi sağlandı.
  - `src/core/jsonDatabase.ts` & `src/modules/admin/AdminContentStudio.tsx`: JSON içe aktarımda `id` boşsa normalize `stem` + şık ile eşleştirme, paket içi mükerrer/emekli atlama koruması ve `Atlanan / Mükerrer` özet sayacı eklendi.
  - `talimatlar/gelen/T-2026-12-27-09-toplu-guncelleme-mukerrerlik-upsert.md` -> `talimatlar/tamamlanan/T-2026-12-27-09-toplu-guncelleme-mukerrerlik-upsert.md` taşındı.
- **Doğrulama:**
  - `bun test` ile 5 test senaryosu (56 assertion) çalıştırıldı ve tümü geçti (varsayılan mükerrer koruması, `id` ve boş-`id` `stem`+şık upsert, `active`->`retired` güncellemesi, değişmeyen satır atlama, `healthCheck` #7/#9 ve tüm non-DOM `runSystemHealthChecks` kontrolleri, JSON upsert).
  - `bun build --external '*'` ile değiştirilen 4 modül (`xlsxImporter.ts`, `jsonDatabase.ts`, `AdminExcelImportPanel.tsx`, `AdminContentStudio.tsx`) hatasız derlendi. (Not: Çevrimdışı ortamda `node_modules` bulunmadığından `tsc --noEmit` / `vite build` çalıştırılamadı; sözdizimi ve modül derlemesi `bun build` ile doğrulandı.)
