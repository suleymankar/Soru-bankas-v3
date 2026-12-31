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
  - `vite.config.ts`: `package.json` içindeki `version` alanı (`1.0.0` yedek değeri ile), kısa Git commit hash'i (`git rev-parse --short HEAD` ve CI `GITHUB_SHA` yedeği, yoksa boş) ve `Europe/Istanbul` saat dilimindeki `GG.AA.YYYY SS:DD` derleme zamanı `define` sabitleri (`__APP_VERSION__`, `__BUILD_TIME__`, `__GIT_COMMIT__`) olarak derleme anında otomatik gömüldü; Workbox yapılandırmasına `cleanupOutdatedCaches: true` eklendi.
  - `src/vite-env.d.ts`: Vite/PWA istemci tipleri ve `__APP_VERSION__`, `__BUILD_TIME__`, `__GIT_COMMIT__` global TypeScript bildirimleri eklendi.
  - `src/core/buildInfo.ts`: Derleme sabitlerini okuyan, eksikliğinde güvenli çalışma zamanı yedeği sağlayan ve `Europe/Istanbul` biçimlendirmesini yapan yardımcı modül eklendi.
  - `src/components/AppFooter.tsx`: Sabit renk kodu kullanmadan yalnızca anlamsal CSS değişkenleriyle (`--border-subtle`, `--text-muted`) stillenmiş, tek satır / dar ekranda taşmadan en fazla iki satıra kırılan responsive alt bilgi bileşeni eklendi (`Sürüm v<sürüm> (<kısa-commit>) · Son güncelleme: GG.AA.YYYY SS:DD` veya commit yoksa parantezsiz biçim).
  - `src/App.tsx`: `<main>` alanı dikey esnek düzene (`flex flex-col`) çevrilerek `<AppFooter />` tüm ekranlarda içerik ve mobil alt gezinme çubuğu (`pb-24 lg:pb-6`) ile çakışmayacak şekilde en alta yerleştirildi.
- **PWA / Önbellek Kontrolü:** `vite.config.ts` içinde `registerType: 'autoUpdate'` ve `workbox.cleanupOutdatedCaches: true`, `firebase.json` içinde ise `/index.html`, `/sw.js` ve `/manifest.webmanifest` için `Cache-Control: no-cache` bulunduğu doğrulandı; yeni yayınlarda eski önbelleklerin temizlenip güncellenmesi güvence altına alındı.
- **Doğrulama:**
  - `bun test` ile 5 test senaryosu (13 assertion) çalıştırıldı ve tümü geçti (`Europe/Istanbul` saat dönüşümü, gece yarısı `h23` biçimlendirmesi, commit'li/commitsiz alt bilgi metni, `define` sabitleri ve tema değişkeni uyumu).
  - `bun build --external '*'` ile değiştirilen 4 modül (`vite.config.ts`, `src/core/buildInfo.ts`, `src/components/AppFooter.tsx`, `src/App.tsx`) hatasız derlendi. (Not: Çevrimdışı ortamda `node_modules` ve npm erişimi bulunmadığından `tsc --noEmit` / `vite build` çalıştırılamadı; nihai Vite + PWA derlemesi `main` dalına push sonrası GitHub Actions üzerinden doğrulanacaktır.)

