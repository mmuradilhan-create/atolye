import type {
  Checked, Detection, Invite, Me, Photo, PhotoUsage, Profile, Role, ShoppingItem, TakeItem, ToolEvent,
  ToolUnit,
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

/** Ekranların bildiği tek veri kapısı. Hatalar her zaman AppError olarak gelir. */
export interface Backend {
  /** true: sunucu yok, veriler geçici ve örnek. */
  readonly demo: boolean;
  /** Her zaman son Android sürümünü indiren adres. */
  readonly installUrl: string | null;

  onSession(listener: (userId: string | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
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

  restore(toolId: string): Promise<void>;
  remove(toolId: string): Promise<void>;
  updateType(typeId: string, name: string, size: string | null, category: string): Promise<void>;
  mergeTypes(from: string, into: string): Promise<void>;

  renameWorkshop(name: string): Promise<void>;
  people(): Promise<Profile[]>;
  invites(): Promise<Invite[]>;
  invite(email: string, fullName: string, role: Role): Promise<string>;
  cancelInvite(email: string): Promise<void>;
  setMember(userId: string, role: Role, active: boolean): Promise<void>;
  resetPassword(userId: string): Promise<string>;
}
