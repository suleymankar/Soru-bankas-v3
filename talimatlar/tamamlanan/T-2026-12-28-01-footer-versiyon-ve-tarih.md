---
id: T-2026-12-28-01
proje: soru-bankasi
hedef: antigravity
durum: bitti
oncelik: normal
kaynak_yolu: "projelerim/soru-bankasi"
cikti_yolu: "projelerim/soru-bankasi (uygulama alt bilgi / footer bileşeni + build yapılandırması)"
---

## Amaç

Akıllı Soru Bankası sitesinde yapılan herhangi bir güncellemenin canlı siteye yansıyıp yansımadığını ve sitenin en son ne zaman güncellendiğini kolayca görebilmek için, sitenin alt kısmına (footer) **otomatik değişen sürüm numarası ve son güncelleme tarih/saat bilgisini** ekle.

## Teknik Kapsam ve Beklenen Davranış

1. **Alt Bilgi (Footer) Gösterimi:**
   - Uygulamanın ana düzeninde (tüm ekranlarda görünür, ancak içeriği örtmeyen) en alta sade, küçük ve koyu temaya uyumlu bir alt bilgi satırı ekle.
   - Gösterilecek bilgi formatı:
     `Sürüm v<sürüm> (<kısa-commit>) · Son güncelleme: GG.AA.YYYY SS:DD`
     *(Örnek: `Sürüm v1.0.0 (a6b10e5) · Son güncelleme: 28.12.2026 02:10`)*
   - Eğer derleme ortamında Git commit bilgisi okunamazsa parantez içindeki kısmı atla; yalnızca `Sürüm v<sürüm> · Son güncelleme: GG.AA.YYYY SS:DD` göster.
   - Tarih ve saat **`Europe/Istanbul`** (UTC+3) saat diliminde biçimlendirilsin.

2. **Her Güncellemede Otomatik Değişme (Sıfır Elle Müdahale):**
   - Projede kullanılan mevcut derleme aracını (`vite`, `next`, `cra` veya statik HTML/build scripti) tespit et; ek kütüphane kurmadan ya da en hafif yöntemle sürüm ve derleme zamanını **build anında otomatik** göm (örneğin Vite için `define` ile `__APP_VERSION__`, `__BUILD_TIME__`, `__GIT_COMMIT__` sabitleri; yoksa build script ile küçük bir `version.json` / sabit modül üretimi).
   - `APP_VERSION` değerini varsa `package.json` içindeki `version` alanından oku (yoksa `1.0.0` başlangıç değeri tanımla).
   - `BUILD_TIME` değeri her `build` / yayında otomatik yenilensin; kullanıcı veya ajan elle tarih değiştirmek zorunda kalmasın.
   - Repo’da `package.json` / mevcut yapılandırmaya uygun küçük bir sürüm notu (istersen `BUILD_NUMBER` veya otomatik `patch` artırma yalnızca CI güvenli ise; aksi halde değişmeyen `package.json` + her build’de otomatik yenilenen `GG.AA.YYYY SS:DD` + kısa commit hash’i yeterlidir ve çakışma riski oluşturmaz).

3. **Mobil, Tablet ve Performans Uyumu:**
   - Android telefon (Chrome Mobile), Huawei MatePad 11.5 ve Onyx Boox ekranlarında taşma yapmadan ortalanmış tek satır (dar ekranda en fazla 2 satıra kırılacak) şekilde tasarla.
   - Mevcut koyu tema renkleriyle uyumlu, gözü yormayan ama rahat okunabilir kontrastta (`text-xs` civarı) olsun.
   - **Sıfır ekstra Firestore okuma/yazma:** Sürüm ve güncelleme tarihi yalnızca derleme/yayın (static build) bilgisinden okunsun; veritabanına gereksiz sorgu atma.
   - Projede PWA / Service Worker varsa yeni build yayınlandığında eski önbelleğin kullanıcıyı yanıltmayacak şekilde güncellenip güncellenmediğini kısaca kontrol et (yalnızca küçük ve güvenli kontrol; büyük refactor yapma).

## Kurallar ve Sınırlar

- Proje Defteri'nde tanımlı kurallara (`02 - Mimari ve Uygulama Planı` ve `AGENTS.md`) uy.
- 23 sütunlu `Sorular` şemasına, soru verilerine ve kullanıcı ilerleme kayıtlarına (Firestore) kesinlikle dokunma.
- Yalnızca alt bilgi (footer) ve sürüm/derleme zamanı enjeksiyonuyla ilgili dosyalarda çalış; gereksiz refactor veya `/swarm` kullanma.
- Rutin ve küçük bir arayüz/build değişikliği olduğu için standart/hafif model (**Neon**) ile tek oturumda tamamla.
- Değişiklikten sonra `build` kontrolü yap ve alt bilginin hata vermeden derlendiğini doğrula.
- **Push/Yetki Engeli Durumu:** Eğer `git push origin main` HTTP 403 veya yetki hatası verirse, önce yeni bir dal (branch) açıp oraya göndermeyi dene; o da reddedilirse commit bilgisini ve değişen dosyaların tam halini raporla, kartı `durum: onay_bekliyor` olarak bırak.
- İş bitince ve değişiklik GitHub'a başarıyla ulaştığında bu kartı `talimatlar/tamamlanan/` (veya `02_Ciktilar_ve_Arsiv/tamamlanan/`) klasörüne taşı, `durum: bitti` yap ve altına kısa **Sonuç Özeti** ekle.

## Sonuç Özeti
- **Değişen ve Eklenen Dosyalar:**
  - `package.json`: Başlangıç uygulama sürümü `"1.0.0"` olarak ayarlandı.
  - `vite.config.ts`: Derleme anında `package.json` sürümü (`__APP_VERSION__`), kısa Git commit hash'i veya CI SHA (`__GIT_COMMIT__`) ve ISO derleme zamanı (`__BUILD_TIME__`) otomatik olarak `define` ile gömüldü; Workbox yapılandırmasına `cleanupOutdatedCaches: true`, `clientsClaim: true`, `skipWaiting: true` eklendi.
  - `src/vite-env.d.ts`: Vite derleme sabitleri için TypeScript bildirimleri eklendi.
  - `src/core/buildInfo.ts`: Derleme bilgilerini okuyan, `Europe/Istanbul` (UTC+3) saat diliminde `GG.AA.YYYY SS:DD` biçimlendirmesi yapan ve commit yoksa parantezli kısmı atlayan `getBuildInfo`, `formatIstanbulDateTime`, `formatBuildLabel` yardımcıları eklendi.
  - `src/components/AppFooter.tsx`: Tüm ekranlarda görünür, anlamsal tema değişkenlerini (`--border-subtle`, `--text-muted`) kullanan, mobil alt gezinme çubuğu ve güvenli alanlarla (`safe-area-inset-bottom`) çakışmayan, dar ekranlarda en fazla 2 satıra kırılan sade alt bilgi bileşeni eklendi.
  - `src/App.tsx`: `AppFooter` bileşeni ana içerik sütununun en altına yerleştirildi.
  - `src/main.tsx`: Üretim ortamında yeni Service Worker etkinleştiğinde (`controllerchange`) eski önbellekli sekmenin tek seferlik temiz yenilenmesi sağlandı.
  - `talimatlar/gelen/T-2026-12-28-01-footer-versiyon-ve-tarih.md` -> `talimatlar/tamamlanan/T-2026-12-28-01-footer-versiyon-ve-tarih.md` taşındı.
- **Doğrulama:**
  - `bun test` ile 6 birim testi (14 assertion) çalıştırıldı ve tümü geçti (`Europe/Istanbul` UTC+3 dönüşümü, gece yarısı geçişi, commit var/yok biçimlendirmesi, Vite `define` okuma/geri dönüş ve `package.json` / `git rev-parse --short HEAD` kontrolleri).
  - `bun build src/core/buildInfo.ts src/components/AppFooter.tsx src/App.tsx src/main.tsx vite.config.ts --external '*'` ile değiştirilen ve eklenen tüm modüller hatasız derlendi. (Not: Çevrimdışı ortamda `node_modules` bulunmadığından tam `vite build` / `tsc --noEmit` GitHub Actions deploy hattında çalışacaktır.)

