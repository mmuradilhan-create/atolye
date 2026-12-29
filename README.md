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
   - "Confirm email" **kapalı** olmalı. Uygulama e-posta göndermez; kişiyi kod doğrular.
   - En kısa şifre uzunluğu 8 olmalı.
   - Yeni kayıt açık kalmalı. Daveti olmayan biri kayıt olamaz, bunu veritabanı engeller.

3. **Alet tanıma.** `supabase/.env.example` dosyasını `supabase/.env.sunucu.local` adıyla kopyalayıp doldur:

   ```bash
   npx supabase secrets set --env-file supabase/.env.sunucu.local
   npx supabase functions deploy --use-api
   ```

4. **İlk atölye.** Supabase panelindeki SQL Editor'de kendi bilgilerinle çalıştır; sonuç davet kodundur:

   ```sql
   insert into public.invites (email, full_name, role, code, workshop_name)
   values ('sen@ornek.com', 'Ad Soyad', 'manager', public.new_invite_code(), 'Atölyenin adı')
   returning code;
   ```

   E-posta küçük harf olmalı, kod 14 gün geçerlidir. Uygulamada "Kodla giriş yap" ile kodu yaz ve şifreni belirle.
   Bu davet yeni bir atölye açar, kullanan kişi de onun sahibi olur: sorumlu atamak, hesap kapatmak ve giriş kodu vermek yalnızca onun yetkisidir.
   Diğer herkesi uygulamadaki Yönetim sekmesinden ekle; onlardan e-posta ve şifre istenmez.

5. **Uygulama.** `.env.example` dosyasını `.env.local` adıyla kopyala. Proje adresini ve
   *publishable* anahtarı yaz. Gizli (*secret*) anahtarı buraya yazma: buradaki her şey telefona iner.

## Birden çok atölye

Bütün atölyeler aynı sunucuyu kullanır ama birbirini görmez. Kişi tek bir atölyeye bağlıdır.

- Yeni atölye, kurulumun 4. adımındaki gibi atölye adı yazılmış bir davetle açılır.
- Uygulamadaki "Yeni atölye aç" seçeneği kapalı gelir. Açmak için:
  `update public.app_settings set signup_open = true;`
  Açmadan önce e-posta onayı, atölye başına tanıma sınırı ve ödeme hazır olmalı. Açıkken herkes hesap
  açabilir ve her tanıma isteği API hesabından düşer.
- Yeni tablo eklerken: `workshop_id` sütunu, okuma kuralı ve `tests/server.test.ts` içindeki yalıtım
  testine satır şart. Fonksiyonlarda `caller.admin` ile yapılan sorguyu `caller.workshopId` ile süz.

## Giriş

- Atölye sahibi e-posta ve şifreyle, ekibi kodla girer. Karekodda kurulum adresi ve kod vardır
  (`src/lib/invite.ts`): telefonun kamerası uygulamayı indirir, uygulamadaki okuyucu kodu alır.
- Kodla giren kişinin hesabında `@kod.atolye.invalid` ile biten yer tutucu bir adres durur; oraya e-posta gitmez.
- Davet kodu 14 gün, telefonu değişene verilen giriş kodu 1 gün geçerlidir. İkisi de bir kez kullanılır.
  Kodu oturuma `enter` fonksiyonu çevirir; giriş kodu kullanılınca kişinin öteki oturumları kapanır.
- `reset-password` yalnızca 12 ve daha eski sürümler için durur.
- "Örnek atölyeyi gez" sunucuya bağlanmaz (`src/lib/backend/demo.ts`). Sunucu adresi verilmeden derlenen
  uygulama da örnek atölyeyle açılır.

## Tanıma modeli

`RECOGNITION_MODEL` hangi Claude modelinin kullanılacağını belirler; kodda varsayılanı yoktur. Güncel adlar
Anthropic'in modeller sayfasındadır. Model değiştirmek için ayarı yeniden gönder, uygulamayı güncellemek gerekmez.

- Karar: en iyi tanıyan Opus modeli kullanılır, sağlayıcıdaki geçici saklama (30 gün) kabul edilmiştir.
- Masrafın çoğu fotoğraftır; uygulama fotoğrafı bu yüzden küçültüp yollar (`src/lib/photo-size.ts`). Gerçek
  fotoğraflarda küçük boyut, üç kat büyüğüyle aynı sonucu verdi.
- Kayıttan sonra küçültülmemiş hali de arkada yüklenir (`x.jpg` → `x-tam.jpg`, `src/lib/full-photos.ts`) ve
  fotoğraf büyütülünce açılır. Claude'a gitmez. Depolamada asıl yeri bunlar kaplar.
- Daha ucuz modele geçmeden önce benzer aletlerle bırakmayı dene: en ucuz model, geri gelmeyen aletlerin üçte
  birine "burada" dedi.
- Gönderilenler: küçültülmüş fotoğraf ve kayıtlı alet adları. Kişi adı, e-posta ve konum gönderilmez.
- `recognitions` tablosunda önerilen ve onaylanan aletler durur; doğruluk buradan ölçülür.
- Bırakma fotoğrafını `check-return` alış fotoğrafıyla karşılaştırır; görünmeyen alet kişinin üstünde kalır.
- Alış ve bırakma birlikte kişi başına günde 80, atölye başına 30 günde 1500 istek sınırı vardır
  (`start_recognition`). Bir atölyenin sınırı `workshops.monthly_photos` alanından değişir.
- Claude Console'da aylık harcama sınırı da koy; kod hatalı olsa bile faturayı o durdurur.
- Kategoriler `supabase/functions/_shared/categories.ts` dosyasındadır; uygulama da aynı dosyayı kullanır.

## Telefonlara dağıtmak

```bash
npx eas-cli@latest build --profile preview --platform android   # doğrudan kurulan APK
npx eas-cli@latest build --profile production --platform android   # Google Play paketi
npx eas-cli@latest submit --profile production --platform android  # Play'de iç denemeye taslak olarak koyar
npx eas-cli@latest build --profile production --platform ios    # TestFlight için
```

`.env.local` buluta gitmez; iki `EXPO_PUBLIC_…` değerini Expo hesabındaki `preview` ve `production` ortamlarına da
ekle. Eksikse derleme durur, çünkü adressiz uygulama herkese örnek atölyeyi açar.

Play'e **ilk** paket elle yüklenir ve o ekranda uygulama imzası olarak Expo'daki anahtar verilir. Google'ın ürettiği
anahtar seçilirse APK kuranlar uygulamayı silip yeniden kurmak zorunda kalır, girişleri de gider.
APK ile mağaza paketi aynı sürüm sayacını kullanır; numarası mağazadakinden büyük bir APK dağıtma.
iOS için ücretli Apple Developer hesabı gerekir; TestFlight sürümü 90 günde bir yenilenir.

### Hatırlatma izni (Android)

Kapalı uygulamanın hatırlatması ancak kesin alarm izniyle zamanında gelir. APK'da `USE_EXACT_ALARM` kurulumda
kendiliğinden verilir. Google Play onu yalnızca alarm ve takvim uygulamalarına açtığı için mağaza sürümünde yoktur
(`app.config.js`); orada uygulama `SCHEDULE_EXACT_ALARM` iznini *Bendekiler* ekranındaki uyarıyla kişiden ister.

### Yeni sürüm

Davet mesajındaki bağlantı `install` fonksiyonudur. Yeni APK çıkınca
`supabase/functions/install/index.ts` içindeki adresi değiştirip fonksiyonu yükle:
`npx supabase functions deploy install`. Expo'daki APK bağlantısı 14 gün sonra kapanır.

iPhone'a gösterilecek adres aynı dosyadaki `IPHONE` değeridir; boşken "henüz iPhone'da yok" yazar. Mağaza
sürümünün daveti aynı adrese `?magaza=1` ile gelir ve Android'de Google Play'e gider.

## Çalıştırırken

- **Hesap ve atölye silme.** Kişi hesabını, sahip atölyeyi uygulamadan siler. Dosyaları ve girişleri `delete-account`
  siler; yarıda kalanı her gece 03:17'de `finish_deletions`, `empty-trash` fonksiyonuna tamamlatır. Bunun için bir kez:
  `update public.app_settings set functions_url = 'https://<proje>.supabase.co/functions/v1';`
  Yeni tablo eklerken `drop_workshop` işlevine de ekle.
- **Eski sürümü durdurmak.** `app_settings.min_version` kabul edilen en eski sürümdür (`1.2.0` gibi). `android_url` ve
  `ios_url` güncelleme düğmesinin adresidir. Yeni sürüm herkese açılmadan değiştirme.
- **Hatalar.** Uygulamanın beklenmeyen hataları kişi ve atölye bilgisi olmadan `app_errors` tablosuna yazılır:
  `select version, screen, message, sum(seen) from public.app_errors where day > current_date - 7 group by 1, 2, 3 order by 4 desc;`
- **Yedek.** Ücretsiz planda otomatik yedek yoktur, fotoğraflar hiçbir planda yedeklenmez. Geri yüklerken önce
  migration'lar, sonra yalnızca veri yüklenir; tersi yetkileri ve giriş tetikleyicisini kaybettirir.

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
| `supabase/functions` | Alet tanıma, bırakma kontrolü, sayım, kodla giriş, hesap silme, kurulum bağlantısı |
