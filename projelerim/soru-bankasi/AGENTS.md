# Akıllı Soru Bankası — Proje Kuralları

Bu klasörde yapılan tüm değişikliklerde aşağıdaki çekirdek kurallar zorunludur:

## Veri ve Soru Kuralları
- **Motor / İçerik Ayrımı:** Uygulama arayüz kodu ile ders/soru içerikleri ayrı tutulur; veri güncellemesi motoru bozmamalıdır.
- **Değişmez ID Formatı:** Soru ID'leri sınav adı içermez; `[ders]-[sıra]` biçimindedir (ör. `mikro-0001`). Mevcut ID asla değiştirilmez veya başka soruya verilmez.
- **Çoklu Sınav Etiketleme:** Ortak ders soruları tek kopya saklanır ve `examTags` dizisiyle etiketlenir (ör. `["kpss-a", "sayistay", "kaymakamlik"]`).
- **Yumuşak Silme (Soft Delete):** Hatalı, mükerrer veya kaynakta karşılığı bulunmayan sorular asla fiziksel olarak silinmez. Durum alanı `"flagged"` (geçici askıda) veya `"retired"` (kalıcı emekli) yapılır.
- **Kaynak Doğrulama:** Açıklamalarda halüsinasyon yasaktır; her soru açıklaması doğrulanmış kaynak ve sayfa referansı (`sourcePage`) taşımalıdır.
- **Şema Alanları:** `createdAt`, `updatedAt`, `questionType` (varsayılan `"multiple_choice"`), `schemaVersion` ve 5 veri kutusu / adaptör ayrımı (özellikle kullanıcı ilerleme kutusu) korunur.

## Arayüz ve Tema Kuralları
- **Varsayılan Koyu Tema:** Sabit renk kodu (hex/rgb) yazma; anlamsal CSS değişkenleri (`--bg-primary`, `--text-primary`, `--accent-primary`) kullan.
- **Grafik ve Formül Uyumu:** SVG grafiklerde `currentColor` ve tema değişkenlerini (`--chart-axis`, `--chart-curve-1`) koru; koyu temada kontrastı bozma.
