# Atölye

Atölyedeki aletlerin kimde olduğunu ve ne zaman geri geleceğini tutan mobil uygulama (Android ve iOS).
Alet alırken fotoğraf çekilir, aletler fotoğraftan tanınır ve tek tek kaydedilir. Kararlar ve kapsam: [PLAN.md](PLAN.md).

## Hemen denemek

```bash
npm install
npm start        # telefonda Expo Go ile karekodu okut, veya: npm run web
```

Sunucu ayarı yapılmadıysa uygulama **deneme sürümünde** açılır: veriler örnektir, kapanınca silinir,
fotoğraf hiçbir yere gönderilmez. Ekranın üstündeki sarı şerit bunu belirtir.

## Kurulum

Gerekenler: bir Supabase projesi ve bir Claude API anahtarı (Claude Console).

1. **Veritabanı.** Supabase'de proje aç (ekip Türkiye'deyse Frankfurt bölgesi yakındır), sonra:

   ```bash
   npx supabase login
   npx supabase link --project-ref <proje-kodu>
   npx supabase db push
   ```

2. **Giriş ayarı.** Supabase panelinde Authentication altındaki e-posta sağlayıcısında:
   - "Confirm email" **kapalı** olmalı. Uygulama e-posta göndermez; kişiyi davet kodu doğrular.
   - En kısa şifre uzunluğu 8 olmalı.
   - Yeni kayıt açık kalmalı. Daveti olmayan biri kayıt olamaz, bunu veritabanı engeller.

3. **Alet tanıma.** `supabase/.env.example` dosyasını `supabase/.env.sunucu.local` adıyla kopyalayıp doldur:

   ```bash
   npx supabase secrets set --env-file supabase/.env.sunucu.local
   npx supabase functions deploy --use-api
   ```

4. **İlk sorumlu.** Supabase panelindeki SQL Editor'de kendi bilgilerinle ve kendi seçeceğin 8 haneli kodla çalıştır:

   ```sql
   insert into public.invites (email, full_name, role, code)
   values ('sen@ornek.com', 'Ad Soyad', 'manager', 'XXXXXXXX');
   ```

   E-posta küçük harf, kod büyük harf ve rakam olmalı. Uygulamada "Davet kodum var" ile hesabını aç.
   İlk sorumlu admin olur: sorumlu atamak, hesap kapatmak ve geçici şifre vermek yalnızca onun yetkisidir.
   Diğer herkesi uygulamadaki Sorumlu sekmesinden davet et.

5. **Uygulama.** `.env.example` dosyasını `.env.local` adıyla kopyala. Proje adresini ve
   *publishable* anahtarı yaz. Gizli (*secret*) anahtarı buraya yazma: buradaki her şey telefona iner.

## Tanıma modeli

`RECOGNITION_MODEL` hangi Claude modelinin kullanılacağını belirler; kodda varsayılanı yoktur. Güncel adlar
Anthropic'in modeller sayfasındadır. Model değiştirmek için ayarı yeniden gönder, uygulamayı güncellemek gerekmez.

- Karar: en iyi tanıyan Opus modeli kullanılır, sağlayıcıdaki geçici saklama (30 gün) kabul edilmiştir.
- Masrafın çoğu fotoğraftır; uygulama fotoğrafı bu yüzden küçültüp yollar (`src/lib/photo-size.ts`). Gerçek
  fotoğraflarda küçük boyut, üç kat büyüğüyle aynı sonucu verdi.
- Daha ucuz modele geçmeden önce benzer aletlerle bırakmayı dene: en ucuz model, geri gelmeyen aletlerin üçte
  birine "burada" dedi.
- Gönderilenler: küçültülmüş fotoğraf ve kayıtlı alet adları. Kişi adı, e-posta ve konum gönderilmez.
- `recognitions` tablosunda önerilen ve onaylanan aletler durur; doğruluk buradan ölçülür.
- Bırakma fotoğrafını `check-return` alış fotoğrafıyla karşılaştırır; görünmeyen alet kişinin üstünde kalır.
- Alış ve bırakma birlikte kişi başına günde 80 istek sınırı vardır (`supabase/functions/_shared/claude.ts`).
- Kategoriler `supabase/functions/_shared/categories.ts` dosyasındadır; uygulama da aynı dosyayı kullanır.

## Telefonlara dağıtmak

```bash
npx eas-cli@latest build --profile preview --platform android   # doğrudan kurulan APK
npx eas-cli@latest build --profile production --platform ios    # TestFlight için
```

`.env.local` buluta gitmez; iki `EXPO_PUBLIC_…` değerini Expo hesabındaki ortam değişkenlerine de ekle.
iOS için ücretli Apple Developer hesabı gerekir; TestFlight sürümü 90 günde bir yenilenir.

### Yeni sürüm

Davet mesajındaki bağlantı `install` fonksiyonudur. Yeni APK çıkınca
`supabase/functions/install/index.ts` içindeki adresi değiştirip fonksiyonu yükle:
`npx supabase functions deploy install`. Expo'daki APK bağlantısı 14 gün sonra kapanır.

## Kontroller

| Komut | Ne yapar |
|---|---|
| `npm run typecheck`, `npm run lint` | Tür ve yazım kontrolü |
| `npm test` | Eşleştirme, seçim ve tarih kuralları |
| `npm run test:server` | Yetkiler, ödünç kuralları ve fonksiyonlar; yerel Supabase için Docker ister |

## Dosyalar

| Yer | İçerik |
|---|---|
| `src/app` | Ekranlar |
| `src/lib` | Kurallar, sunucu bağlantısı, fotoğraf, hatırlatma |
| `src/content/help.ts` | Yardım ekranının metni |
| `supabase/migrations` | Tablolar, yetkiler ve bütün yazma işlemleri |
| `supabase/functions` | Alet tanıma, bırakma kontrolü, geçici şifre, kurulum bağlantısı |
