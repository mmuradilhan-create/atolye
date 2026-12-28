// Yardım ekranının metni. Aynı metin tanıtım dokümanında da var; birini değiştirince
// ötekini de değiştir. Ekranlardaki düğme adlarıyla birebir aynı olmalı.
export type HelpSection = {
  title: string;
  lead?: string;
  steps?: string[];
  points?: { title?: string; text: string }[];
  note?: string;
};

export const HELP: HelpSection[] = [
  {
    title: 'Ne işe yarar',
    lead: 'Uygulama, atölyedeki her aletin o an kimde olduğunu ve ne zaman geri geleceğini gösterir. Alet alırken fotoğraf çekersin; uygulama aletleri tanır, her birini fotoğraftan kesip adıyla kaydeder. Geri bırakırken yine fotoğraf çekersin ve alet üstünden düşer.',
    note: 'Alet listesini önceden girmek gerekmez. Liste, ekip alet aldıkça kendiliğinden oluşur.',
  },
  {
    title: 'Alet alırken',
    steps: [
      'Ana ekranda Al düğmesine bas.',
      'Aldığın aletleri üst üste binmeyecek şekilde yan yana koy ve tek fotoğraf çek.',
      'Uygulamanın bulduğu aletleri kontrol et. Yanlış adı düzelt, fazlayı çıkar, eksik olanı Alet ekle ile yaz.',
      'Soru çıkarsa cevapla. Örneğin kayıtlı bütün penseler dışarıdaysa, elindekinin yeni bir pense mi olduğunu yoksa birinden mi devraldığını sorar.',
      'Geri getireceğin zamanı seç ve Kaydet düğmesine bas.',
    ],
    note: 'Uygulama aletleri tanıyamazsa işlem durmaz; aletleri elle ekleyip devam edersin.',
  },
  {
    title: 'Alet bırakırken',
    steps: [
      'Ana ekranda Bırak düğmesine bas.',
      'Bıraktığın aletleri seç.',
      'Aletleri yerine koy ve hepsi görünecek şekilde fotoğrafını çek.',
      'Uygulama fotoğrafı alırken çektiğinle karşılaştırır. Eksik bir alet varsa adını söyler. Unuttuysan yerine koyup yeniden çek.',
      'Sonucu kontrol et ve Bıraktım düğmesine bas.',
    ],
    note: 'Fotoğrafta görünmeyen alet, sen aksini seçmedikçe üstünde kalır. Bıraktım, fotoğrafta çıkmadı dersen bu, aletin geçmişine yazılır. Bırakma fotoğrafı da geçmişte durur. Alet sonradan bulunamazsa en son nereye bırakıldığına buradan bakılır. Aletin ekranındaki büyük fotoğraf da her alışta ve bırakışta yenilenir.',
  },
  {
    title: 'Süre ve hatırlatmalar',
    lead: 'Süren dolmadan 1 saat önce ve dolduğu anda telefonuna hatırlatma gelir. Bunun için uygulama ilk sorduğunda bildirimlere izin ver.',
    points: [
      { text: 'İş uzadıysa ana ekranda alete dokun ve Süreyi uzat düğmesiyle yeni zamanı seç. Uzatmalar aletin geçmişinde görünür.' },
      { text: 'Geciken aletler listede herkese kırmızı görünür.' },
    ],
  },
  {
    title: 'Kayıp, bozuk veya başkasındaki alet',
    points: [
      { title: 'Kayıp veya bozuk', text: 'Aleti listede aç, Kayıp ya da Bozuk düğmesine bas ve kısa bir not yaz. Alet senin üstündeyse üstünden düşer, sorumlu listede görür.' },
      { title: 'Aradığın alet yerinde yok', text: 'Aletler sekmesinde adını yaz ya da üstteki kategori düğmelerinden seç. Kimde olduğunu ve ne zaman getireceğini görürsün.' },
      { title: 'Aleti arkadaşından aldın', text: 'Her zamanki gibi Al ile fotoğraf çek. Uygulama aletin onda göründüğünü söyler, Ondan devraldım seçeneğine basınca kayıt sana geçer.' },
    ],
  },
  {
    title: 'Sorumlu ne yapar',
    lead: 'Sorumlunun ekranında fazladan bir Sorumlu sekmesi vardır. Buradan:',
    points: [
      { text: 'Dışarıdaki aletleri görür, gecikenler en üstte durur.' },
      { text: 'Kişi davet eder. Uygulama 8 haneli bir kod verir. Paylaş düğmesi kodu ve kurulum bağlantısını birlikte gönderir; kişi bu kodla kendi hesabını açar.' },
      { text: 'Yanlış alet adını düzeltir, iki farklı adla kaydolmuş aynı aleti birleştirir, hatalı kaydı kaldırır.' },
      { text: 'Bulunan veya onarılan aleti yeniden kullanıma açar.' },
      { text: 'Bir başkasının üstündeki aleti geri bırakılmış olarak işaretler.' },
    ],
    note: 'Sorumlulardan biri aynı zamanda admindir. Sorumlu atamayı, şifresini unutan kişiye geçici şifre vermeyi ve ayrılan kişinin hesabını kapatmayı yalnızca admin yapar.',
  },
  {
    title: 'Fotoğraflar ve gizlilik',
    lead: 'Kayıtlar ve fotoğraflar atölyenin kendi kapalı hesabında durur. Yalnızca davet edilen ekip üyeleri görebilir.',
    points: [
      { text: 'Alırken ve bırakırken çekilen fotoğrafların küçültülmüş hali, aletlerin tanınması için Claude adlı yapay zekâya gönderilir. Yanında yalnızca kayıtlı alet adları gider; kişi adı, e-posta ve konum bilgisi gitmez. Fotoğraf orada en fazla 30 gün geçici olarak saklanabilir. Kötüye kullanım şüphesi ve yasal zorunluluk bunun istisnasıdır.' },
    ],
    note: 'Fotoğraf çekerken kadraja insan girmemesine dikkat et.',
  },
  {
    title: 'Sık sorulanlar',
    points: [
      { title: 'Aynı aletten birkaç tane varsa ne olur?', text: 'Her birine numara verilir: Pense 1, Pense 2, Pense 3. Uygulama kaçının atölyede, kaçının dışarıda olduğunu sayar.' },
      { title: 'İnternet yoksa çalışır mı?', text: 'Hayır. Almak ve bırakmak için internet gerekir. Bağlantı gelince tekrar dene.' },
      { title: 'Şifremi unuttum, ne yapayım?', text: 'Admin sana geçici bir şifre verir. Girdikten sonra Hesabım ekranından değiştir.' },
      { title: 'Telefonumu değiştirdim, kayıtlarım gider mi?', text: 'Hayır. Yeni telefonda aynı e-posta ve şifreyle gir, hepsi yerinde olur.' },
    ],
  },
];
