---
id: T-2026-12-27-08
proje: soru-bankasi
hedef: antigravity
durum: bitti
oncelik: normal
kaynak_yolu: "projelerim/soru-bankasi + 02 - Mimari ve Uygulama Planı"
cikti_yolu: "MyDrive/04.01_Soru_Bankası_ve_AI/Soru Bankası Uygulaması/Akilli_Soru_Bankasi_Gelistirme_Onerileri_2026-12-27.md"
---

## Amaç

Akıllı Soru Bankası projesinin mevcut kod tabanını ve mimarisini inceleyerek uygulanabilir geliştirme önerileri raporu hazırla. Kod değişikliği veya PR yapma; yalnızca önceliklendirilmiş öneri dokümanı üret.

## Kapsam (Kısa ve Odaklı)

- **Performans & Firestore Maliyeti:** Gereksiz okuma/yazma, önbellekleme ve sayfalama iyileştirmeleri.
- **Soru Şeması & Kapalı Kaynak Kilidi:** `sourcePage` ve `retired` durumlarının arayüz/veri doğrulama tarafında sağlamlaştırılması (orijinal 23 sütunlu toplu yükleme yapısını bozmadan).
- **Mobil & Koyu Tema UX:** Android telefon, Huawei MatePad 11.5 ve Onyx Boox kullanımına uygun pratik iyileştirmeler.
- **Kod Kalitesi & Otomasyon:** Test, hata yakalama ve modül ayrıştırma için en yüksek etkili 3-5 teknik öneri.

## Kurallar ve Sınırlar

- Proje Defteri'nde tanımlı kurallara (`02 - Mimari ve Uygulama Planı` ve `AGENTS.md`) uy.
- Kaynak kodda hiçbir değişiklik yapma; yalnızca `cikti_yolu` konumuna geliştirme önerileri raporunu kaydet.
- Eğer bu oturumda Google Drive'a doğrudan yazma erişimin yoksa raporu repo içinde `talimatlar/tamamlanan/Akilli_Soru_Bankasi_Gelistirme_Onerileri_2026-12-27.md` konumuna yazıp karta not düşerek `durum: onay_bekliyor` yap.
- Otomasyonda `/swarm` kullanma; rutin/hafif model (**Neon**) ile tek oturumda tamamla.
- Belirsiz veya kritik bir engel çıkarsa dur, not ekle ve `durum: onay_bekliyor` yap.
- İş bitince bu kartı `talimatlar/tamamlanan/` (veya `02_Ciktilar_ve_Arsiv/tamamlanan/`) klasörüne taşı ve `durum: bitti` yap.

## Sonuç Özeti
- **Değişen Dosyalar:**
  - `talimatlar/gelen/T-2026-12-27-08-soru-bankasi-gelistirme-onerileri.md` -> `talimatlar/tamamlanan/T-2026-12-27-08-soru-bankasi-gelistirme-onerileri.md` taşındı ve `durum: bitti` olarak güncellendi (kural gereği kaynak kodda hiçbir değişiklik yapılmadı).
  - Google Drive çıktısı doğrulandı: `MyDrive/04.01_Soru_Bankası_ve_AI/Soru Bankası Uygulaması/Akilli_Soru_Bankasi_Gelistirme_Onerileri_2026-12-27.md` (Drive ID: `1RX6jFCqAo6OYx58G-ZilSISfhiqiboS4`, 22.6 KB).
- **Doğrulama:**
  - Google Drive üzerindeki raporun mevcut kod tabanı (`src/adapters/firebaseSync.ts`, `src/context/AppContext.tsx`, `src/components/SvgChartRenderer.tsx`, `src/modules/admin/AdminContentStudio.tsx`, `src/core/jsonDatabase.ts`, `firestore.rules`, `.github/workflows/firebase-hosting.yml`), `projelerim/soru-bankasi/AGENTS.md` ve `02 - Mimari ve Uygulama Planı` ile uyumlu ve eksiksiz olduğu satır/dosya bazında doğrulandı.
  - `git status` ve bekleyen diğer karta (`T-2026-12-28-01-footer-versiyon-ve-tarih.md`) dokunulmadığı kontrol edildi.
