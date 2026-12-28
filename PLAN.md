# Atölye – Uygulama Planı

## Amaç
Atölyedeki kayıtlı aletlerin kaybolmasını önlemek. Her aletin o anda kimde olduğu ve ne zaman geri geleceği bilinir.

## Kararlar
- Mobil uygulama, Android ve iOS. Atölyede internet var, uygulama çevrimiçi çalışır.
- 15-20 kişilik atölye ekibi kullanır; herkese açık değildir.
- İki rol: **kullanıcı** (alır, bırakır) ve **sorumlu** (ayrıca listeyi ve kişileri yönetir). Kişileri sorumlu davet eder. Sorumlulardan biri **admin** olur; sorumlu atamak, hesap kapatmak ve geçici şifre vermek yalnızca onda.
- Aletler fotoğraftan Claude API ile tanınır. En iyi tanıyan Opus modeli kullanılır.
- **Önceden girilen alet listesi yok.** Liste, ekip alet aldıkça oluşur; her alet fotoğraftan kesilip adıyla kaydedilir.
- Aynı aletten birden fazla olabilir, her birine numara verilir.
- **Gizlilik:** kayıtlar ve fotoğraflar atölyenin kapalı hesabında durur. Tanıma için API'ye fotoğraf ve alet adları gider, oradaki geçici saklama kabul edildi. Kişi adı, e-posta ve konum gitmez.

## Ana akışlar

### Alet alma
1. Kullanıcı "Al"a basar, fotoğraf çeker.
2. Uygulama aletleri tanır, tek tek keser, kayıtlı listeyle eşleştirir.
3. Kullanıcı yanlışları düzeltir, eksikleri ekler, çıkan soruları cevaplar.
4. Geri getireceği zamanı seçer, kaydeder.

### Alet bırakma
1. Kullanıcı üstündeki aletlerden bıraktıklarını seçer.
2. Bıraktığı yerin fotoğrafını çeker, onaylar.

### Özel durumlar
| Durum | Uygulama ne yapar |
|---|---|
| Tanıma çalışmadı | Aletler elle eklenir, işlem durmaz |
| Alet listede yok | Yeni alet olarak eklenir |
| Kayıtlıların hepsi dışarıda | "Ondan devraldım" mı, "Yeni bir tane" mi diye sorar |
| Aynı alet iki adla kaydoldu | Sorumlu kayıtları birleştirir |
| İş uzadı | Kullanıcı süreyi uzatır, geçmişte görünür |
| Alet kayıp veya bozuk | Kullanıcı bildirir, sorumlunun listesine düşer |

## Teknik yapı
| Parça | Seçim | Neden |
|---|---|---|
| Uygulama | React Native + Expo, TypeScript | Tek kodla Android ve iOS |
| Sunucu, veritabanı, giriş, fotoğraf deposu | Supabase | Hepsi tek yerde, ayrı sunucu kurulmaz |
| Alet tanıma | Claude API, sunucu üzerinden | API anahtarı telefona hiç inmez |
| Hatırlatma | Telefonun kendi bildirimi | Ek hizmet gerektirmez |

## Durum
- [x] Veritabanı, yetkiler, ödünç kuralları
- [x] Tanıma fonksiyonu (sahte cevapla denendi)
- [x] Ekranlar, Yardım, tanıtım dokümanı
- [ ] Supabase projesi ve Claude API anahtarı ([README](README.md#kurulum))
- [ ] **Gerçek alet fotoğraflarıyla tanıma doğruluğunu ölçmek**
- [ ] Gerçek telefonda deneme: kamera, hatırlatmalar, tarih seçici
- [ ] Ekiple deneme: Android'de APK, iOS'ta TestFlight

### Sonraya kalanlar
Sorumluya gecikme bildirimi, QR etiket, raporlar, internetsiz kullanım, birden fazla atölye
