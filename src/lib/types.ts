export type Role = 'member' | 'manager';
export type ToolStatus = 'available' | 'out' | 'lost' | 'broken';

export type Profile = {
  id: string; fullName: string; role: Role; active: boolean;
  /** Atölye sahibi: sorumlunun yaptıklarına ek olarak sorumlu atar, hesap kapatır, şifre verir. */
  isAdmin: boolean;
};
/** Giriş yapan kişi. */
export type Me = Profile & {
  workshop: string;
  /** Kodla girdi: e-postası ve şifresi yok, çıkarsa atölye sahibinden yeni kod ister. */
  codeOnly: boolean;
};
export type Invite = {
  /** Yenilemek ve silmek için sunucudaki adı. */
  key: string;
  fullName: string; role: Role; code: string; until: Date;
  /** Süresi dolmuş, bu kodla artık girilemez. */
  expired: boolean;
};

/** Kodun kime ait olduğu; girmeden önce gösterilir. */
export type CodeOwner = {
  name: string; workshop: string; role: Role;
  /** Davet eden. */
  by: string | null;
  /** Hesabı zaten var, yeni telefonda giriyor. */
  login: boolean;
  /** Dolu ise bu kişi yeni atölyenin sahibidir; e-posta ve şifreyle kaydolur. */
  email: string | null;
};

/** Atölyenin sahibi, bekleyen devir önerisi ve silineceği gün. */
export type Ownership = {
  owner: { id: string; name: string };
  /** Yalnızca atölye sahibi ve önerilen kişi görür. */
  offer: { userId: string; name: string; until: Date } | null;
  deleteAt: Date | null;
};

export type SummaryTool = { toolId: string; name: string; size: string | null };
/** Atölyenin bir dönemi. Bilerek kişi adı taşımaz. */
export type Summary = {
  /** En az bir hareket olan gün sayısı. */
  days: number;
  returns: number; onTime: number;
  /** Aynı uzunluktaki bir önceki dönem. */
  returnsBefore: number; onTimeBefore: number;
  short: (SummaryTool & { units: number; days: number; handovers: number })[];
  /** Tek kez geç dönen de içindedir. */
  late: (SummaryTool & { returns: number; late: number })[];
  idle: (SummaryTool & { lastTaken: Date })[];
  /** En çok alınanlar. */
  used: (SummaryTool & { units: number; times: number })[];
  /** Her günün alışı, eskiden yeniye; sonuncusu bugündür. */
  daily: DayCount[];
  /** Kayıp ve bozuk bildirilenler, bırakma fotoğrafında eksik çıkanlar. */
  lost: Alerts; broken: Alerts; unseen: Alerts;
  /** Bırakma fotoğrafı kontrol edilememiş dönüşler. */
  unchecked: number;
};
export type DayCount = { day: Date; taken: number };
/** solved: içinden bulunan veya onarılan. */
export type Alerts = { tools: number; solved: number };

/** Tek bir fiziksel alet: "Pense #2". */
export type ToolUnit = {
  toolId: string;
  typeId: string;
  name: string;
  size: string | null;
  category: string;
  unitNo: number;
  status: ToolStatus;
  photoPath: string | null;
  loanId: string | null;
  holderId: string | null;
  holderName: string | null;
  takenAt: Date | null;
  dueAt: Date | null;
  /** Bırakma fotoğrafında yoktu veya takımı eksikti; sorumlu henüz yerine bakmadı. */
  unseen: { note: string; by: string; at: Date } | null;
};

/** Ödünçteki alet: ödünç alanları kesin dolu. */
export type LoanedUnit = ToolUnit & {
  loanId: string;
  holderId: string;
  holderName: string;
  takenAt: Date;
  dueAt: Date;
};

export type ToolType = {
  typeId: string;
  name: string;
  size: string | null;
  category: string;
  photoPath: string | null;
  units: ToolUnit[];
};

/** Biten malzeme; yenisi alınana kadar Alınacaklar listesinde durur. */
export type ShoppingItem = {
  toolId: string; name: string; size: string | null; category: string; photoPath: string | null;
  by: string; at: Date;
};

/** Son 30 günde yapılan otomatik tanıma ve atölyenin hakkı. */
export type PhotoUsage = { used: number; allowed: number };

export type EventKind =
  | 'added' | 'taken' | 'returned' | 'extended' | 'transferred'
  | 'lost' | 'broken' | 'restored' | 'removed';

export type ToolEvent = {
  id: number;
  kind: EventKind;
  actorName: string;
  dueAt: Date | null;
  note: string | null;
  photoPath: string | null;
  createdAt: Date;
};

export type Photo = { uri: string; base64: string; width: number; height: number };

/** Fotoğrafın 0-1 arası oranları. */
export type Box = { x: number; y: number; width: number; height: number };

export type Detection = {
  name: string;
  size: string | null;
  category: string;
  typeId: string | null;
  sure: boolean;
  box: Box;
};

/** Bırakma fotoğrafında tek aletin durumu. missing: takımın içinde eksik görünen parça. */
export type Checked = {
  loanId: string;
  seen: 'yes' | 'no' | 'unsure';
  missing: string | null;
  /** Bırakma fotoğrafındaki yeri. */
  box: Box | null;
};

export type TakeItem = { photoPath: string | null } & (
  | { kind: 'existing'; typeId: string }
  | { kind: 'new_unit'; typeId: string }
  | { kind: 'new_type'; name: string; size: string | null; category: string }
  | { kind: 'transfer'; toolId: string }
);
