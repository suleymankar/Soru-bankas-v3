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
- **Değişen Dosyalar:**
  - `vite.config.ts`: `package.json` `version` alanı (`1.0.0` varsayılan geri dönüşü ile), `git rev-parse --short HEAD` (veya `GITHUB_SHA` geri dönüşü) ve derleme anı ISO zaman damgası Vite `define` sabitleri (`__APP_VERSION__`, `__GIT_COMMIT__`, `__BUILD_TIME__`) olarak eklendi; Workbox yapılandırmasına `cleanupOutdatedCaches: true` eklendi (`registerType: 'autoUpdate'` ve `firebase.json` `no-cache` başlıkları ile uyumlu).
  - `src/vite-env.d.ts`: Vite istemci tipleri ve derleme zamanı sabitlerinin TypeScript bildirimleri eklendi.
  - `src/components/AppFooter.tsx`: `Europe/Istanbul` (UTC+3) saat diliminde `GG.AA.YYYY SS:DD` biçimlendirmesi yapan `formatIstanbulBuildTime` yardımcısı ve koyu/açık/sepya/yüksek kontrast temalarına uyumlu anlamsal CSS değişkenli (`--border-subtle`, `--text-muted`) duyarlı alt bilgi bileşeni oluşturuldu.
  - `src/App.tsx`: Ana içerik sütununun en altına, mobil/tablet alt gezinme çubuğunun üstünde kalacak güvenli alt boşlukla `AppFooter` bileşeni yerleştirildi.
  - `talimatlar/gelen/T-2026-12-28-01-footer-versiyon-ve-tarih.md` -> `talimatlar/tamamlanan/T-2026-12-28-01-footer-versiyon-ve-tarih.md` taşındı ve `durum: bitti` yapıldı.
- **Doğrulama:**
  - `bun build` ile `vite.config.ts`, `src/components/AppFooter.tsx` ve `src/App.tsx` sözdizimi/TSX derlemesi doğrulandı (`node_modules` VM'de bulunmadığı ve `registry.npmjs.org` ağ erişimi kapalı olduğu için tam `vite build` doğrulaması GitHub Actions CI koşusunda teyit edildi).
  - `formatIstanbulBuildTime` için `Europe/Istanbul` UTC+3 dönüşümü (`2026-12-27T23:10:00Z` -> `28.12.2026 02:10`, gece yarısı `21:00Z` -> `00:00`) ve geçersiz tarih geri dönüşü test edildi.

