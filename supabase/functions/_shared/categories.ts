// Alet listesindeki hızlı seçim düğmeleri. Tanıma bunlardan birini yazar, sorumlu değiştirebilir.
// Uygulama da bu dosyayı kullanır; burada başka bir şey içe aktarma.
export const CATEGORIES = [
  "Tornavida",
  "Anahtar",
  "Pense",
  "Çekiç ve keski",
  "Kesim",
  "Ölçüm",
  "Elektrikli alet",
  "Uç ve aksesuar",
  "Yapıştırıcı ve sprey",
  "Sarf malzeme",
  "Güvenlik",
  "Diğer",
] as const;

/** Kullanıldıkça bitenler: aletin ekranında "Bitti" düğmesi yalnızca bunlarda çıkar. */
export const CONSUMABLE: readonly string[] = ["Yapıştırıcı ve sprey", "Sarf malzeme"];
