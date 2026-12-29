// Yardım ekranının metni. Aynı metin tanıtım dokümanında da var; birini değiştirince
// ötekini de değiştir. *Yıldız* arasındaki ad koyu yazılır; ekrandaki adla birebir aynı olmalı.
export type HelpItem = {
  title: string;
  /** Doğru ve yanlış örnek fotoğraf. */
  photos?: 'take' | 'return';
  lead?: string;
  steps?: string[];
  points?: { title?: string; text: string }[];
  note?: string;
  /** Yalnızca Android'de görünür: iPhone uygulamasında başka telefonun adı geçemez (Apple 2.3.10). */
  android?: { steps: string[]; note: string };
  /** Cevabın altındaki düğme: telefonun uygulama ayarları veya yeni sürüm (yalnızca Android). */
  button?: 'settings' | 'update';
};

/** manager: yalnızca sorumlu ve atölye sahibi görür. */
export type HelpGroup = { title: string; manager?: true; items: HelpItem[] };

export const HELP: HelpGroup[] = [
  {
    title: 'Al ve bırak',
    items: [
      {
        title: 'Alet nasıl alınır?',
        photos: 'take',
        steps: [
          'Aletleri yan yana koy.',
          '*Bendekiler* ekranında *Al* düğmesine bas, tek fotoğraf çek.',
          'Tanınan aletler fotoğrafta numaralıdır. Numarasız kalan varsa *Alet ekle*, adı yanlışsa *Düzelt*, fazlaysa çarpıya bas. *Soruyu cevapla* çıkarsa ona bas.',
          '*Devam* düğmesine bas, geri getireceğin zamanı seç.',
          '*Kaydet* düğmesine bas. Sarı onay ekranı çıkınca aletler senin üstündedir.',
        ],
      },
      {
        title: 'Alet nasıl bırakılır?',
        photos: 'return',
        steps: [
          'Aletleri yerine koy.',
          '*Bendekiler* ekranında *Bırak* düğmesine bas. Birden fazla alet varsa bıraktıklarını seç.',
          '*Fotoğraf çek* düğmesine bas, aletleri yerindeyken çek.',
          'Uygulama aletleri fotoğrafta arar, bulduklarını numaralar. Eksik yoksa *Bıraktım* düğmesine bas. Yeşil onay ekranı çıkınca iş bitmiştir.',
        ],
        note: 'Bu fotoğraf saklanır. Alet sonradan bulunamazsa ekranını aç: *Geçmiş* bölümünün ilk satırında en son kimin, ne zaman, nereye bıraktığı görünür. Fotoğrafa dokununca büyür, iki parmakla yakınlaşır.',
      },
      {
        title: 'İşim uzadı, süreyi nasıl uzatırım?',
        lead: '*Bendekiler* ekranında alete dokun ve *Süreyi uzat* düğmesine bas. Yeni zamanı seç, alttaki *Süreyi uzat* düğmesiyle kaydet. Hazır zamanlar uymuyorsa *Başka bir zaman* seçeneğine bas, gün ve saati seç.',
        note: 'Uzatmalar aletin geçmişinde görünür. Geciken aletler listede herkese kırmızı görünür.',
      },
      {
        title: 'Aradığım alet kimde?',
        lead: '*Aletler* sekmesinde adını, ölçüsünü ya da alan kişinin adını yaz. Kimde olduğunu ve ne zaman geleceğini listede görürsün.',
        note: 'Üstteki düğmeler listeyi daraltır: kategoriler, *Atölyede*, *Dışarıda*, *Geciken*, *Kayıp*, *Bozuk*. *Hepsi* seçimi kaldırır. Çok az alet varken bu düğmeler çıkmaz.',
      },
    ],
  },
  {
    title: 'Bir sorun var',
    items: [
      {
        title: 'Aleti yanlış tanıdı',
        points: [
          { title: '“Hangisi?” diye soruyorsa', text: 'Aletin üstünde yazan ölçüye ya da doğru ada dokun. Hiçbiri değilse *Başka* düğmesine bas ve adını yaz.' },
          { title: 'Kaydetmediysen', text: 'Aletin altındaki *Düzelt* yazısına bas. Doğru adı yaz ya da altta önerilen adlardan birine dokun.' },
          { title: 'Kaydettiysen', text: 'Sorumluya söyle, kaydı o düzeltir.' },
        ],
      },
      {
        title: 'Aletlerin tanınması uzun sürüyor',
        lead: 'Genelde birkaç saniye sürer. Uzarsa *Beklemeden elle ekle* düğmesi çıkar, ona basıp adını kendin yaz. Bağlantı koptuysa *Tekrar dene* aynı fotoğrafı yeniden gönderir.',
      },
      {
        title: 'Aldığımdan az alet çıktı',
        photos: 'take',
        points: [
          { text: 'Aletleri yan yana, aralarında boşluk kalacak şekilde koy ve *Yeniden çek* düğmesine bas. Liste yeni fotoğrafla baştan oluşur.' },
          { text: 'Yine çıkmazsa ya da hiç alet tanınmazsa *Alet ekle* düğmesine bas ve adını yaz. Ölçüyü adın yanına yazabilirsin.' },
          { text: 'Yanlışlıkla çıkardığın aleti *Geri al* ile getirirsin.' },
          { text: 'Aletler tek fotoğrafa sığmıyorsa sığanları kaydet, kalanlar için yeniden *Al* düğmesine bas.' },
        ],
      },
      {
        title: '“Elindeki hangisi?” diye soruyor',
        lead: 'Bu aletin kayıtlı olanları atölyede görünmüyor. Sana uyanı seç:',
        points: [
          { title: 'Devraldım', text: 'Aleti adı yazan kişiden aldın. Kayıt sana geçer.' },
          { title: 'Zaten üstümde olan', text: 'Alet zaten sende kayıtlı. İkinci kez kaydedilmez.' },
          { title: 'Yeni bir tane', text: 'Aynı aletten bir tane daha varmış, ilk kez kaydediliyor.' },
          { title: 'Kayıp olanı buldum', text: 'Kayıp görünen alet elinde.' },
          { title: 'Bozuk olanı aldım', text: 'Bozuk görünen aleti aldın.' },
        ],
        note: 'Aynı aletten birkaç tane varsa her birinin numarası olur: Pense 1, Pense 2.',
      },
      {
        title: 'Aleti arkadaşımdan aldım',
        lead: '*Al* ile fotoğrafını çek ve arkadaşının adı yazan *Devraldım* seçeneğine bas. Kayıt senin üstüne geçer.',
        note: 'Seçenek görünmüyorsa aletin altındaki *Düzelt* yazısına bas, orada çıkar.',
      },
      {
        title: 'Al ya da Bırak düğmesine basmayı unuttum',
        points: [
          { title: 'Alırken unuttuysan', text: 'Alet hâlâ sendeyse şimdi *Al* ile kaydet. Geri koyduysan bir şey yapman gerekmez.' },
          { title: 'Bırakırken unuttuysan', text: 'Aletin yanına dön ve şimdi *Bırak* ile fotoğrafını çek. Dönemiyorsan sorumluya söyle, senin yerine o bırakır.' },
        ],
      },
      {
        title: 'Bırakırken “Emin değilim, yerinde mi?” yazıyor',
        lead: 'Uygulama aleti seçemedi, sana soruyor. Alet yerindeyse *Yerinde, bıraktım*, değilse *Bende kalsın* seçeneğine bas.',
      },
      {
        title: 'Bırakırken kontrol uzun sürüyor',
        lead: 'Uzarsa *Beklemeden bırak* düğmesi çıkar. O zaman aletlerin yerinde olduğuna kendin bak. Kontrolsüz bıraktığın aletin geçmişine yazılır.',
      },
      {
        title: 'Bırakırken “Fotoğrafta görünmüyor” yazıyor',
        points: [
          { title: 'Yerine koymayı unuttuysan', text: 'Şimdi koy ve *Yeniden çek* düğmesine bas.' },
          { title: 'Alet sendeyse', text: '*Bende kalsın* seçili dursun. Yalnızca ötekiler bırakılır.' },
          { title: 'Yerinde ama çıkmadıysa', text: '*Bıraktım, fotoğrafta çıkmadı* seçeneğine bas. Bu, aletin geçmişine yazılır ve sorumlu yerine bakar.' },
          { title: 'Takımın bir parçası eksikse', text: 'Parçayı yerine koyup yeniden çek. Eksik bırakıyorsan *Böyle bıraktım* seçeneğine bas.' },
        ],
      },
      {
        title: 'Bant, yapıştırıcı gibi malzeme bitti',
        lead: 'Malzemenin ekranını aç, *Bitti* düğmesine bas ve onayla. Üstünden düşer, geri getirmen gerekmez. Sorumlunun *Alınacaklar* listesine yazılır.',
        points: [
          { title: 'Bir kısmı kaldıysa', text: '*Kalanı bırak* düğmesine bas, yerine koyup fotoğrafını çek.' },
          { title: 'Yenisi alındıysa', text: 'Her zamanki gibi *Al* ile fotoğrafını çek. Kayıt kendiliğinden geri gelir.' },
        ],
        note: '*Bitti* düğmesi yalnızca *Sarf malzeme* ile *Yapıştırıcı ve sprey* kategorilerinde çıkar. Kategori yanlışsa sorumlu düzeltir.',
      },
      {
        title: 'Alet kayboldu ya da bozuldu',
        lead: '*Aletler* sekmesinde aleti aç, *Kayıp bildir* ya da *Bozuk bildir* düğmesine bas. Nedenini seç, istersen not yaz ve bildir. Alet üstündeyse düşer, sorumlu listesinde görür.',
        note: 'Alet başkasının üstündeyse bu düğmeler çıkmaz. O kişi ya da sorumlu bildirir. Kayıp aletin ekranında en son görüldüğü fotoğraf ve zamanı durur. Alet bulunursa sorumlu yeniden kullanıma açar.',
      },
      {
        title: 'Hatırlatma gelmiyor',
        lead: 'Hatırlatma, süren dolmadan 1 saat önce ve dolduğunda gelir. Aleti getirmezsen ertesi gün bir kez daha gelir. Gelmiyorsa:',
        steps: [
          'Alttaki *Ayarları aç* düğmesine bas.',
          '*Bildirimler* satırına gir, izni aç.',
        ],
        note: 'Hesabından çıkış yaptıysan hatırlatma gelmez, yeniden giriş yap.',
        android: {
          steps: [
            '*Bendekiler* ekranında *İzin ver* düğmesi çıkıyorsa ona bas ve izni aç.',
            'Samsung telefonda *Ayarları aç* ile açılan ekranda *Pil* satırına gir ve *Kısıtlanmadı* ya da *Kısıtlanmamış* yazanı seç.',
            'Yine gelmezse telefonun ayarlarında *Pil*, sonra *Arka plan kullanım sınırları* bölümüne gir. Atölye uyuyan uygulamalar arasındaysa çıkar.',
          ],
          note: 'Hatırlatma kuruluyken üstte küçük bir çalar saat simgesi görünür, bu normaldir.',
        },
        button: 'settings',
      },
      {
        title: 'Kamera açılmıyor',
        points: [
          { title: '“Kamera izni gerekiyor” yazıyorsa', text: 'Alttaki *Ayarları aç* düğmesine bas. *İzinler* satırı varsa ona gir, sonra kameraya izin ver.' },
          { title: '“Kamera açılamadı” yazıyorsa', text: 'Kamerayı kullanan başka uygulamaları kapat ve yeniden dene.' },
        ],
        button: 'settings',
      },
      {
        title: 'İnternet yokken çalışır mı?',
        lead: 'Hayır. Almak ve bırakmak için internet gerekir. Bulunduğun ekranı kapatma, bağlantı gelince yeniden dene.',
        note: 'Bağlantı koparsa son bilinen liste ve saati görünür, bağlantı gelince yenilenir. “Kayıt bitmedi” yazıyorsa ekranı kapatma, internet gelince aynı düğmeye yeniden bas. Alet iki kez kaydedilmez.',
      },
    ],
  },
  {
    title: 'Hesap ve uygulama',
    items: [
      {
        title: 'Yeni sürüm nasıl kurulur?',
        steps: [
          'Alttaki *Yeni sürümü indir* düğmesine bas.',
          'İnen dosyayı aç ve kurulumu onayla. Telefon sorarsa bu kaynağa izin ver.',
        ],
        note: 'Eski uygulamayı silme, yenisi üstüne kurulur. Kayıtların durur.',
        button: 'update',
      },
      {
        title: 'Telefonumu değiştirdim',
        steps: [
          'Atölye sahibinden giriş kodu iste.',
          'Yeni telefonda uygulamayı aç, *Kodla giriş yap* düğmesine bas.',
          'Karekodu okut, gelen mesajı yapıştır ya da kodu yaz.',
        ],
        note: 'Kayıtların yerinde durur. Eski telefondaki oturum kendiliğinden kapanır. Uygulamayı silip yeniden kurduysan da yol aynıdır.',
      },
      {
        title: 'E-posta ve şifreyle giriyorum',
        points: [
          { title: 'Şifreni unuttuysan', text: 'Atölye sahibinden giriş kodu iste ve *Kodla giriş yap* ile gir.' },
          { title: 'Değiştirmek için', text: '*Bendekiler* ekranında sağ üstteki kişi simgesine bas. Yeni şifreni yaz ve *Şifreyi değiştir* düğmesine bas.' },
        ],
      },
      {
        title: 'Fotoğrafları kim görür?',
        lead: 'Uygulamada yalnızca senin atölyendeki kişiler görür. Başka atölyeler ne kayıtlarını ne fotoğraflarını görebilir.',
        points: [
          { text: 'Alırken ve bırakırken çekilen fotoğrafların küçültülmüş hali, aletlerin tanınması için Claude adlı yapay zekâya gönderilir. Yanında yalnızca kayıtlı alet adları gider; hesabındaki ad, e-posta ve konum bilgisi gönderilmez.' },
          { text: 'Fotoğraf orada en fazla 30 gün geçici olarak saklanabilir. Kötüye kullanım şüphesi ve yasal zorunluluk bunun istisnasıdır.' },
        ],
        note: 'Fotoğraf çekerken kadraja insan girmemesine dikkat et.',
      },
      {
        title: '“Yeni sürüm gerekli” yazıyor',
        lead: 'Kullandığın sürüm eskimiş. *Yeni sürümü al* düğmesine bas ve kur. Yeniden giriş yapman gerekmez, kayıtların durur.',
      },
      {
        title: 'Hesabımı silmek istiyorum',
        lead: '*Bendekiler* ekranında sağ üstteki kişi simgesine, sonra *Hesabımı sil* düğmesine bas.',
        points: [
          { title: 'Silinen', text: 'Giriş bilgilerin, adın ve çektiğin fotoğraflar. Aletin güncel ve son görüldüğü fotoğrafı yenisi çekilene kadar durur.' },
          { title: 'Kalan', text: 'Alet kayıtları atölyede kalır. Senin adın yerine *Ayrılan kişi* yazar.' },
          { title: 'Üstünde alet varsa', text: 'Önce bırak. Bırakmazsan adın, alet geri alınana kadar, en çok 30 gün görünür.' },
        ],
      },
      {
        title: 'Sorumlu ne yapar, atölye sahibi ne yapar?',
        points: [
          { title: 'Herkes', text: 'Alır, bırakır, kendi süresini uzatır, kayıp veya bozuk aleti bildirir.' },
          { title: 'Sorumlu', text: 'Ayrıca gecikenleri izler, ekibe kişi ekler, özete bakar, biten malzemenin listesini tutar, alet kayıtlarını düzeltir, başkasının üstündeki aleti geri alır, kayıp veya bozuk aleti yeniden kullanıma açar.' },
          { title: 'Atölye sahibi', text: 'Atölyeyi uygulamada açan kişidir. Sorumlunun yaptığı her şeyi yapar. Sorumluları o seçer, giriş kodunu o verir, hesabı o kapatır, atölyenin adını o değiştirir.' },
        ],
      },
    ],
  },
  {
    title: 'Yönetim',
    manager: true,
    items: [
      {
        title: 'Aletleri önceden listeye girmem gerekir mi?',
        lead: 'Hayır. Liste, ekip alet aldıkça kendiliğinden oluşur.',
      },
      {
        title: 'Aletini getirmeyeni nasıl uyarırım?',
        lead: '*Yönetim* sekmesindeki *Kimde ne var* listesinde geciken kişi en üstte durur. Yanındaki *Hatırlat* düğmesi hazır bir mesaj açar, istediğin uygulamayla gönderirsin.',
      },
      {
        title: 'Ekibe kişi nasıl eklenir?',
        steps: [
          '*Yönetim* sekmesinde sağ üstteki *Kişiler*, sonra *Kişi ekle* düğmesine bas.',
          'Adını soyadını yaz, *Karekod oluştur* düğmesine bas. E-posta ve şifre gerekmez.',
          'Kişi yanındaysa karekodu telefonunun kamerasıyla okutur ve uygulamayı çıkan adresten indirir. Uygulamada *Kodla giriş yap*, *Karekodu okut* der ve aynı karekodu bir kez daha okutur.',
          'Uzaktaysa *Mesajla gönder* düğmesine bas. Kişi gelen mesajı kopyalar, uygulamada *Gelen mesajı yapıştır* düğmesine basar.',
        ],
        note: 'Kişi girince kod ekranında *Atölyeye katıldı* yazar. Kod 14 gün geçerlidir ve bir kez kullanılır. Kullanılmayan kod *Bekleyen davetler* altında durur: *Kodu göster* yeniden açar, süresi dolanı *Yenile* yeniler.',
      },
      {
        title: 'Özet ekranı ne gösterir?',
        lead: '*Yönetim* sekmesindeki *Özet* satırına bas. Son 30 veya 7 günü gösterir.',
        points: [
          { title: 'Dönüşler', text: 'Çubuğun yeşil kısmı zamanında, kırmızı kısmı geç dönenlerdir. Yüzde ve önceki dönemle karşılaştırma, 20 dönüşten sonra çıkar.' },
          { title: 'Kayıp, bozuk ve eksik', text: 'Bu dönemde kaç aletin kayıp ya da bozuk bildirildiği, kaçının bırakma fotoğrafında eksik çıktığı ve kaçının sonradan bulunduğu ya da onarıldığı.' },
          { title: 'Yetişmeyen aletler', text: 'İş gününün çoğunda hiçbiri atölyede kalmayan aletler. İkincisini almaya değer mi, buradan görürsün.' },
          { title: 'Geç dönen aletler', text: 'Dönüş süresi sık aşılan aletler. Süresi dolduktan sonra uzatılanlar da sayılır.' },
          { title: 'En çok alınan aletler', text: 'En çok kullanılanlar. Bakım ve yedek için önce bunlara bak.' },
          { title: '60 gündür alınmayanlar', text: 'Yerinde duruyor mu diye bakman gereken aletler.' },
        ],
        note: 'Özet aletleri anlatır, kişi adı göstermez.',
      },
      {
        title: 'Başkasının üstündeki alet geri geldi',
        lead: '*Yönetim* sekmesinde alete dokun ve *Geri alındı* düğmesine bas. Aletleri görünmeyen kişinin önce adına dokun. O kişide başka aletler de varsa geri gelenleri seç. Fotoğrafı çek, sonra *Geri alındı* düğmesine bas.',
      },
      {
        title: 'Alet kaydı yanlış',
        lead: '*Aletler* sekmesinde aleti aç ve *Kaydı düzenle* düğmesine bas.',
        points: [
          { title: 'Adı yanlışsa', text: 'Düzelt ve *Değişiklikleri kaydet* düğmesine bas.' },
          { title: 'Aynı alet iki adla kayıtlıysa', text: '*Başka kayıtla birleştir* bölümünde öteki kaydı ve kalacak adı seç, *Birleştir* düğmesine bas. Fotoğraflar ve geçmiş silinmez. Fazla görünen tane varsa kaldır.' },
          { title: 'Kayıt fazlaysa', text: '*Kaldır* düğmesine bas. Alet dışarıdaysa önce geri alınmalı.' },
        ],
      },
      {
        title: 'Yönetim’de “Fotoğrafta görülmedi” yazıyor',
        lead: 'Biri aleti bıraktığını söyledi ama bırakma fotoğrafında alet yoktu ya da takımı eksikti. Alete dokun ve yerine bak.',
        points: [
          { title: 'Yerindeyse', text: '*Yerinde, gördüm* düğmesine bas, listeden çıkar.' },
          { title: 'Takımın parçası eksikse', text: 'Uyarı, takım yeniden alınıp bırakılsa da durur. Parça bulununca *Parça tamam* düğmesine bas.' },
          { title: 'Yerinde değilse', text: 'Bırakana sor. Bulunmazsa *Kayıp bildir* düğmesine bas.' },
        ],
      },
      {
        title: 'Alınacaklar listesi nedir?',
        lead: 'Ekibin *Bitti* dediği malzemeler *Yönetim* sekmesinin en altında, *Alınacaklar* başlığında toplanır. *Paylaş* listeyi mesaj olarak gönderir.',
        points: [
          { title: 'Alındı', text: 'Malzeme yeniden *Atölyede* görünür, satır kalkar. Yenisi fotoğrafla alınırsa satır kendiliğinden kalkar.' },
          { title: 'Artık alınmayacaksa', text: 'Malzemenin adına, sonra *Alınmayacak, çıkar* düğmesine bas.' },
        ],
      },
      {
        title: 'Otomatik tanıma hakkı nedir?',
        lead: 'Her atölyenin 30 günde yapabileceği fotoğraf tanıma sayısı sınırlıdır. Hakkın büyük kısmı kullanılınca *Yönetim* sekmesinde uyarı çıkar. Hak dolarsa aletler elle eklenir, bırakma fotoğrafı saklanır ama kontrol edilmez.',
      },
      {
        title: 'Kayıp alet bulundu, bozuk alet onarıldı',
        lead: 'Aleti aç ve *Bulundu, kullanıma aç* ya da *Onarıldı, kullanıma aç* düğmesine bas.',
      },
      {
        title: 'Giriş kodu, sorumlu atama, hesap kapatma, atölyenin adı',
        lead: 'Bunları yalnızca atölye sahibi yapar. İlk üçü için *Kişiler* ekranında kişinin adına dokun.',
        points: [
          { title: 'Giriş kodu ver', text: 'Telefonu değişen ya da şifresini unutan kişi içindir. Karekodu okutur ya da *Mesajla gönder* ile iletirsin. Kod 1 gün geçerlidir, kişi girince eski telefonundaki oturum kapanır.' },
          { title: 'Sorumlu yap', text: 'Kişinin ekranında *Yönetim* sekmesi açılır.' },
          { title: 'Hesabı kapat', text: 'Kişi artık giremez, geçmişi durur. Üstünde alet varsa önce geri alınmalı.' },
          { title: 'Atölyenin adı', text: '*Yönetim* sekmesinde sağ üstteki çark simgesine bas, adı yazıp *Adı kaydet* düğmesine bas.' },
        ],
      },
      {
        title: 'Atölyeyi başkasına devretmek ya da silmek',
        lead: 'İkisi de atölye sahibi içindir. *Yönetim* sekmesinde sağ üstteki çark simgesine bas.',
        points: [
          { title: 'Atölyeyi devret', text: 'Kişiyi seç. O kişi kendi telefonunda *Hesabım* ekranından kabul eder, e-postasını ve şifresini belirler. Öneri 14 gün geçerlidir. Sen sorumlu olarak kalırsın.' },
          { title: 'Atölyeyi sil', text: 'Aletler, geçmiş, fotoğraflar ve ekipteki herkesin hesabı silinir. 30 gün sonrasını seçersen o güne kadar vazgeçebilirsin. *Hemen sil* geri alınamaz.' },
        ],
      },
    ],
  },
];
