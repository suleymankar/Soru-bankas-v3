# Ana Depo Ajan Anayasası (Monorepo)

Bu depo birden fazla bağımsız projeyi barındırır. Her ajan oturumu yalnızca kendisine verilen görev kartının sınırları içinde çalışır ve kota verimliliğini önceler.

## 1. Depo Yapısı
- `talimatlar/gelen/` — İşlenmeyi bekleyen görev kartları (`.md`)
- `talimatlar/tamamlanan/` — Tamamlanan görev kartlarının arşivi
- `projelerim/<proje-kodu>/` — Her projenin izole kaynak kod ve veri klasörü

## 2. Otomasyon Çalışma Akışı (Sırayla Uygula)
1. **Boşsa Hemen Dur:** `talimatlar/gelen/` klasöründe üst bilgisinde `durum: bekliyor` yazan `.md` kartı yoksa başka hiçbir dosya okuma. Tek satır `"Yeni talimat yok."` yaz ve oturumu kapat.
2. **Tek Koşuda Tek Kart:** Birden fazla bekleyen kart varsa öncelik sırasına (`kritik` > `yuksek` > `normal` > `dusuk`), eşitlikte dosya adına göre **yalnızca 1 kartı** seç ve diğerlerine dokunma.
3. **Yarım Kalan İşi Kontrol Et:** İşe başlamadan önce `git status` ve son commit'i kontrol et; önceki oturum kotadan kesildiyse yapılanları tekrar etme, kaldığı yerden tamamla.
4. **Proje Kurallarını Oku:** Karttaki `proje`, `kaynak_yolu` ve `cikti_yolu` alanlarını oku. Hedef proje klasöründe (`projelerim/<proje-kodu>/AGENTS.md`) yerel bir kural dosyası varsa onu da uygula.
5. **Doğrula ve Kaydet:** Değişiklik sonrası ilgili yapı/şema doğrulamasını (JSON sözdizimi, build veya test) çalıştır.

## 3. Kart Kapatma ve Sonsuz Döngü Koruması
- **İş tamamlandıysa:** Kartın YAML üst bilgisini `durum: bitti` yap, en alta kısa bir `## Sonuç Özeti` (değişen dosyalar + doğrulama) ekle ve kartı `talimatlar/tamamlanan/` klasörüne taşı.
- **Belirsizlik veya kritik hata varsa:** Tahminle değişiklik yapma. Kartı `talimatlar/gelen/` içinde bırak, üst bilgisini `durum: onay_bekliyor` yap ve `## Engel Notu` başlığıyla sorunu kısaca yaz. *(Sonraki koşular yalnızca `durum: bekliyor` kartlarını alacağı için döngü oluşmaz.)*

## 4. Kota, Kapsam ve Güvenlik Sınırları
- **Kapsam Kilidi:** Kartta belirtilen `kaynak_yolu`, `cikti_yolu` ve `talimatlar/` dışındaki hiçbir proje veya dosyayı düzenleme.
- **Kota Ekonomisi:** Otomatik koşularda `/swarm` kullanma. Gereksiz tam depo taraması yapma; yalnızca ilgili dosyaları oku.
- **Gizli Bilgi Yasağı:** API anahtarı, GitHub PAT, `.env` veya Firebase özel anahtarlarını asla depoya ekleme veya çıktıya yazma.
- **Git Disiplini:** `git push --force` veya geçmiş silme işlemi yapma. Commit mesajlarını görev kimliğiyle başlat: `[T-YYYY-AA-GG-01] Kısa özet`.
