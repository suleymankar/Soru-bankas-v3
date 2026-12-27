---
id: T-2026-12-27-09
proje: soru-bankasi
hedef: antigravity
durum: bekliyor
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
