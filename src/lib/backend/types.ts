import type { Counting, LastCount, Unseen } from '../count';
import type {
  Checked, CodeOwner, Detection, Invite, Me, Ownership, Photo, PhotoUsage, Profile, Role, ShoppingItem, Summary,
  TakeItem, ToolEvent, ToolUnit,
} from '../types';

export type Recognition = { recognitionId: string | null; tools: Detection[] };

export type ReturnCheck = { checkId: string | null; tools: Checked[] };

export type ReturnInput = {
  loanIds: string[];
  photoPath: string;
  checkId: string | null;
  /** Ödünç kimliği → aletin bu fotoğraftan kesilmiş hali. Aletin ana fotoğrafı olur. */
  crops: Record<string, string>;
};

export type NewWorkshop = { workshop: string; fullName: string; email: string; password: string };

export type TakeInput = {
  photoPath: string;
  dueAt: Date;
  items: TakeItem[];
  recognitionId: string | null;
};

/** Kişi, atölye ve alet bilgisi taşımaz. */
export type ErrorReport = {
  /** render: ekran çizilemedi, fatal: uygulama kapandı, unexpected: ekranda "beklenmeyen sorun" yazdı. */
  kind: 'render' | 'fatal' | 'unexpected';
  screen: string; message: string; stack: string;
  version: string; platform: string; os: string; device: string;
};

/** Ekranların bildiği tek veri kapısı. Hatalar her zaman AppError olarak gelir. */
export interface Backend {
  /** true: sunucu yok, veriler geçici ve örnek. */
  readonly demo: boolean;
  /** Her zaman son Android sürümünü indiren adres. */
  readonly installUrl: string | null;

  onSession(listener: (userId: string | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  /** Kod kime ait? Kodu harcamaz. */
  codeOwner(code: string): Promise<CodeOwner>;
  /** Kodla girer; e-posta ve şifre istemez. */
  enter(code: string): Promise<void>;
  /** Yeni atölyenin sahibi, davetindeki e-posta ve seçtiği şifreyle kaydolur. */
  join(email: string, code: string, password: string): Promise<void>;
  /** Sunucu yeni atölye açmaya izin veriyor mu? */
  signupOpen(): Promise<boolean>;
  /** Yeni atölye açar; açan kişi onun sahibi olur. */
  openWorkshop(input: NewWorkshop): Promise<void>;
  signOut(): Promise<void>;
  changePassword(password: string): Promise<void>;
  profile(userId: string): Promise<Me>;

  units(): Promise<ToolUnit[]>;
  events(toolId: string): Promise<ToolEvent[]>;

  recognize(photo: Photo): Promise<Recognition>;
  /** Bırakma fotoğrafında hangi aletler görünüyor? Kaydı değiştirmez. */
  checkReturn(photo: Photo, loanIds: string[]): Promise<ReturnCheck>;
  uploadPhoto(photo: Photo): Promise<string>;
  /** Yüklenmiş bir fotoğrafın yanına küçültülmemiş halini koyar. */
  uploadFull(path: string, photo: Photo): Promise<void>;
  photoUrl(path: string): Promise<string>;
  /** Küçültülmemiş hali. Yoksa (eski veya henüz yüklenmemiş fotoğraf) hata verir. */
  fullPhotoUrl(path: string): Promise<string>;

  take(input: TakeInput): Promise<void>;
  giveBack(input: ReturnInput): Promise<void>;
  extend(loanId: string, dueAt: Date): Promise<void>;
  report(toolId: string, status: 'lost' | 'broken', note: string): Promise<void>;
  /** Malzeme bitti: listeden kalkar, Alınacaklar'a yazılır. */
  finish(toolId: string): Promise<void>;

  shopping(): Promise<ShoppingItem[]>;
  /** bought: yenisi alındı, malzeme yeniden atölyede. Değilse alınmayacak, listeden çıkar. */
  settle(toolId: string, bought: boolean): Promise<void>;
  photoUsage(): Promise<PhotoUsage>;
  summary(days: number): Promise<Summary>;

  restore(toolId: string): Promise<void>;
  remove(toolId: string): Promise<void>;
  updateType(typeId: string, name: string, size: string | null, category: string): Promise<void>;
  mergeTypes(from: string, into: string): Promise<void>;

  renameWorkshop(name: string): Promise<void>;
  people(): Promise<Profile[]>;
  invites(): Promise<Invite[]>;
  /** key verilirse o davet yeni kodla yenilenir. */
  invite(fullName: string, role: Role, key?: string): Promise<string>;
  cancelInvite(key: string): Promise<void>;
  setMember(userId: string, role: Role, active: boolean): Promise<void>;
  /** Telefonu değişen kişi için tek kullanımlık kod. */
  loginCode(userId: string): Promise<string>;

  /** Kendi hesabını siler. Atölye sahibi önce atölyeyi devretmeli ya da silmelidir. */
  deleteAccount(): Promise<void>;
  ownership(): Promise<Ownership>;
  /** Atölyeyi birine önerir. null: sahip öneriyi geri alır ya da önerilen kişi istemez. */
  offerWorkshop(userId: string | null): Promise<void>;
  /** Önerilen atölyeyi devralır; bundan sonra bu e-posta ve şifreyle girer. */
  takeOver(email: string, password: string): Promise<void>;
  /** 30 gün sonra silinmek üzere işaretler; false vazgeçer. */
  scheduleWorkshopDeletion(on: boolean): Promise<void>;
  /** Atölyeyi ve bütün hesapları hemen siler. name: onaylamak için yazılan ad. */
  deleteWorkshop(name: string): Promise<void>;
  /** Sunucunun kabul ettiği en eski sürüm ve yenisinin alınacağı yer. Giriş gerekmez. */
  requirements(): Promise<{ minVersion: string; updateUrl: string | null }>;
  /** Giriş gerekmez. */
  reportError(report: ErrorReport): Promise<void>;
  /** Fotoğrafla sayım; bütün işlemleri yalnızca sorumlu yapar. */
  counting(): Promise<Counting>;
  /** Süren sayım varsa ona dokunmaz. */
  startCount(): Promise<void>;
  /** Yer ekler; placeId verilirse adını değiştirir. Yerin kimliğini döndürür. */
  saveCountPlace(name: string, placeId?: string): Promise<string>;
  removeCountPlace(placeId: string): Promise<void>;
  /** Fotoğraftaki aletleri bulur. Dönen kimlik saveCountPhoto ile sayıma eklenir. */
  recognizeCount(photo: Photo): Promise<string>;
  saveCountPhoto(input: CountPhotoInput): Promise<void>;
  /** item: fotoğraftaki kaçıncı alet. typeId null ise listedekilerin hiçbiri değil. */
  answerCountItem(photoPath: string, item: number, typeId: string | null): Promise<void>;
  /** Fotoğrafta çıkmayan ama yerinde görülen adet. */
  setCountByHand(countId: string, typeId: string, units: number): Promise<void>;
  finishCount(countId: string, result: CountOutcome): Promise<void>;
  /** Süren sayımı ve fotoğraf kayıtlarını siler, yerler kalır. */
  cancelCount(countId: string): Promise<void>;
  setCountMonths(months: number): Promise<void>;
}

export type CountPhotoInput = {
  countId: string; placeId: string; photoPath: string; width: number; height: number;
  recognitionId: string;
};

export type CountOutcome = Pick<LastCount, 'expected' | 'seen'> & {
  unseen: Pick<Unseen, 'typeId' | 'units' | 'unsure'>[];
};
