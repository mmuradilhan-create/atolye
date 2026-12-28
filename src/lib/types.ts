export type Role = 'member' | 'manager';
export type ToolStatus = 'available' | 'out' | 'lost' | 'broken';

export type Profile = {
  id: string; fullName: string; role: Role; active: boolean;
  /** Atölye sahibi: sorumlunun yaptıklarına ek olarak sorumlu atar, hesap kapatır, şifre verir. */
  isAdmin: boolean;
};
/** Giriş yapan kişi. */
export type Me = Profile & { workshop: string };
export type Invite = { email: string; fullName: string; role: Role; code: string };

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
  /** Atölyede sayılıyor ama son bırakma fotoğrafında yoktu veya takımı eksikti; yerine bakılmadı. */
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
