# AkademikPusula

KPSS A Grubu (Mikro İktisat) odaklı, Firebase Authentication (Google ile Giriş) ve Cloud Firestore bulut eşitlemeli modüler sınav hazırlık platformu.

## Yerel Çalıştırma

```bash
npm install
npm run dev
```

Uygulama varsayılan olarak `http://localhost:3000` adresinde açılır.

## Firebase Hosting ile Canlıya Alma (Önerilen)

### Yöntem A: Telefondan İndirmeden (GitHub Actions → Firebase Hosting)
Projede `.github/workflows/firebase-hosting.yml` hazırdır. Bilgisayar olmadan telefondan yayınlamak için:

1. AI Studio'dan projeyi **Private** bir GitHub reposuna gönderin.
2. [Firebase Console](https://console.firebase.google.com/project/ai-studio-applet-webapp-4d43f/hosting) → **Hosting** bölümünden Hosting'i etkinleştirin.
3. [Firebase Console → Project Settings → Service Accounts](https://console.firebase.google.com/project/ai-studio-applet-webapp-4d43f/settings/serviceaccounts/adminsdk) sayfasında **Generate new private key** ile JSON anahtarını oluşturun ve içeriğini kopyalayın.
4. GitHub deponuzda **Settings → Secrets and variables → Actions → New repository secret** bölümüne gidin:
   - **Name:** `FIREBASE_SERVICE_ACCOUNT`
   - **Secret:** Kopyaladığınız JSON içeriği
5. GitHub'da **Actions → Deploy to Firebase Hosting → Run workflow** butonuna dokunun.

### Yöntem B: Bilgisayar veya Codespaces Terminalinden
```bash
npm install -g firebase-tools
firebase login
npm install
npm run build
firebase deploy --only hosting
```

Yayın tamamlandığında uygulama şu adreste açılır:
`https://ai-studio-applet-webapp-4d43f.web.app`

> **Not:** `*.web.app` adresi Firebase Authentication'da varsayılan olarak yetkili alan adı (Authorized Domain) sayıldığı için **Google ile Giriş** ek ayar gerekmeden doğrudan çalışır.

## GitHub Üzerinde Çalıştırma (Alternatif)

### GitHub Codespaces (Private Repoda Doğrudan Çalıştırma)
1. GitHub deponuzda yeşil **Code → Codespaces → Create codespace on main** butonuna tıklayın.
2. Terminalde `npm install && npm run dev` (veya canlı yayın için `npm run build && npx firebase-tools deploy --only hosting`) komutunu çalıştırın.

### GitHub Pages
`.github/workflows/deploy.yml` iş akışı hazırdır. **Settings → Pages → Source: GitHub Actions** seçilerek kullanılabilir. Yeni alan adınızı Firebase Console → **Authentication → Settings → Authorized domains** listesine eklemeyi unutmayın.

## Güvenlik Kuralları

Firestore güvenlik kuralları `firestore.rules`, veri şeması ise `firebase-blueprint.json` dosyasında tanımlıdır. Uygulamayı geniş bir kullanıcı kitlesine açmadan önce `firestore.rules` dosyasını kendi yetkilendirme ihtiyaçlarınıza göre gözden geçirmeniz önerilir.
