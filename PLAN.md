# Atölye – Uygulama Planı

## Amaç
Atölyedeki kayıtlı aletlerin kaybolmasını önlemek. Her aletin o anda kimde olduğu ve ne zaman geri geleceği bilinir.

## Verilen kararlar
- Mobil uygulama, Android ve iOS
- Aletler fotoğraftan yapay zekâ API'si ile tanınır
- Atölyede internet var, uygulama çevrimiçi çalışır

## Varsayımlar (onay bekliyor)
- Uygulamayı yalnızca atölye ekibi kullanır, herkese açık değildir
- İki rol vardır: **kullanıcı** (alır, bırakır) ve **sorumlu** (listeyi ve kişileri yönetir)
- Kişileri sorumlu davet eder, giriş e-posta ile yapılır
- Uygulama dili Türkçedir

## Ana akışlar

### Alet alma
1. Kullanıcı "Al"a basar, uygulama içinden fotoğraf çeker.
2. Yapay zekâ fotoğraftaki aletleri **kayıtlı listeyle** eşleştirip önerir.
3. Kullanıcı yanlışları düzeltir, eksikleri listeden ekler, onaylar.
4. Geri getireceği tarih ve saati seçer, kaydeder.

### Alet bırakma
1. Kullanıcı "Bendekiler" listesinden bıraktığı aletleri seçer.
2. Bıraktığı yerin fotoğrafını çeker, onaylar.

### Özel durumlar
| Durum | Uygulama ne yapar |
|---|---|
| Alet tanınmadı veya API cevap vermedi | Kullanıcı listeden arayıp seçer, işlem durmaz |
| Alet listede yok | "Listede yok" bildirimi sorumluya gider |
| Alet başkasında görünüyor | Kimde olduğunu gösterir, devralmak isteyip istemediğini sorar |
| Aynı aletten birden fazla var | Hangisi olduğunu kullanıcı seçer (ileride QR) |
| İş uzadı | Kullanıcı süreyi uzatır, uzatma geçmişte görünür |
| Alet kayıp veya bozuk | Kullanıcı bildirir, aletin durumu değişir |

## Ekranlar
1. Giriş
2. Ana ekran: "Al" ve "Bırak" düğmeleri, bendeki aletler, kalan süre
3. Kamera
4. Tanınan aletleri onaylama
5. Geri getirme tarihi ve saati
6. Alet listesi ve arama
7. Alet detayı: fotoğraf, durum, kimde, geçmiş
8. Sorumlu ekranı: dışarıdaki ve geciken aletler, alet ekleme, kişi davet etme

## Bildirimler
- Süre dolmadan 1 saat önce ve dolduğunda: kullanıcıya
- Gecikince: kullanıcıya ve sorumluya

## Teknik yapı
| Parça | Seçim | Neden |
|---|---|---|
| Uygulama | React Native + Expo, TypeScript | Tek kodla Android ve iOS |
| Sunucu, veritabanı, giriş, fotoğraf deposu | Supabase | Hepsi tek yerde, ayrı sunucu kurulmaz |
| Alet tanıma | Claude API, sunucu üzerinden | API anahtarı telefona hiç inmez |
| Bildirim | Expo Push | İki platformda da çalışır |

### Veri
- **kisiler**: ad, e-posta, rol
- **aletler**: ad, kategori, ölçü, referans fotoğraf, durum (atölyede / dışarıda / kayıp / bozuk)
- **odunc**: alet, kişi, alış zamanı, söz verilen dönüş, gerçek dönüş, alış ve bırakış fotoğrafı
- **tanimalar**: fotoğraf, yapay zekânın önerisi, kullanıcının onayladığı (doğruluk buradan ölçülür)

### Tanıma için notlar
- API'ye fotoğrafla birlikte kayıtlı alet listesi gönderilir, cevap yalnızca bu listeden seçilir.
- Fotoğraf göndermeden önce küçültülür, maliyet düşer.
- Önce güçlü model denenir, ucuz model aynı fotoğraflarda yeterliyse ona geçilir.
- Fotoğraflar API sağlayıcısına gider ve orada bir süre saklanabilir. Kadrajda insan olmaması önerilir.

## Yapım sırası
1. **Tanıma denemesi:** gerçek alet fotoğraflarıyla doğruluk ölçülür
2. **Temel:** giriş, roller, alet listesi
3. **Al / Bırak:** elle seçerek çalışan tam akış
4. **Yapay zekâ:** fotoğraftan öneri
5. **Takip:** bildirimler, sorumlu ekranı
6. **Ekiple deneme:** iOS'ta TestFlight, Android'de Google Play dahili test

### Sonraya kalanlar
QR etiket, raporlar, internetsiz kullanım, birden fazla atölye

## Açık sorular
- [ ] Yaklaşık kaç alet var, listesi hazır mı?
- [ ] Kaç kişi kullanacak?
- [ ] Aynı aletten birden fazla var mı?
