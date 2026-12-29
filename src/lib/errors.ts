/** Kullanıcıya gösterilecek hata. Kodlar veritabanındaki public.fail() ile aynıdır. */
const MESSAGES = {
  offline: 'Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.',
  login_invalid: 'E-posta veya şifre yanlış.',
  code_invalid: 'Bu kod tanınmadı. Harfleri kontrol et ya da sorumludan yeni kod iste.',
  code_used: 'Bu kod daha önce kullanılmış. Atölye sahibinden yeni giriş kodu iste.',
  code_expired: 'Bu kodun süresi dolmuş. Yeni kod iste.',
  too_many_tries: 'Çok fazla yanlış kod girildi. Bir saat sonra tekrar dene.',
  signup_closed: 'Şu an yeni atölye açılamıyor.',
  password_weak: 'Şifre en az 8 karakter olmalı.',
  not_member: 'Hesabın kapalı görünüyor. Atölye sahibiyle konuş.',
  not_manager: 'Bunu yalnızca sorumlu yapabilir.',
  not_admin: 'Bunu yalnızca atölye sahibi yapabilir.',
  photo_missing: 'Fotoğraf yüklenemedi. Tekrar dene.',
  photo_invalid: 'Fotoğraf okunamadı. Yeniden çek.',
  due_invalid: 'Geri getirme zamanı ileri bir tarih olmalı, en fazla 1 yıl.',
  clock_wrong: 'Telefonunun saati veya tarihi yanlış görünüyor. Telefonun ayarlarından düzelt, sonra tekrar dene.',
  items_invalid: 'En az bir alet seçmelisin.',
  name_invalid: 'Ad 2 ile 80 karakter arasında olmalı.',
  already_saved: 'Bu alış zaten kaydedildi. Üstündekilere bak, eksik varsa yeniden Al düğmesine bas.',
  list_full: 'Alet listesi doldu. Sorumlu, kullanılmayan aletleri kaldırsın.',
  none_available: 'Aletlerden birini az önce başkası aldı. Listeyi kontrol et.',
  type_gone: 'Bu alet listeden kaldırılmış. Listeyi yenile.',
  type_exists: 'Bu adla kayıtlı bir alet zaten var. İkisini birleştirebilirsin.',
  tool_is_out: 'Alet şu an birinde. Önce geri alınmalı.',
  already_yours: 'Bu alet zaten sende görünüyor.',
  not_yours: 'Alet başkasında görünüyor. Yalnızca o kişi veya sorumlu bildirebilir.',
  loan_gone: 'Aletlerden biri artık sende görünmüyor. Listeyi yenile.',
  email_invalid: 'E-posta adresi geçersiz.',
  already_member: 'Bu e-postayla zaten bir hesap var. Kapatılmış hesap Ekip listesinden yeniden açılır.',
  cannot_change_self: 'Kendi yetkini değiştiremezsin.',
  member_has_tools: 'Bu kişide hâlâ alet var. Önce onları geri almalı.',
  not_found: 'Kayıt bulunamadı.',
  owner_first: 'Önce atölyeyi devret ya da sil.',
  offer_gone: 'Bu öneri artık geçerli değil. Atölye sahibi yeniden önermeli.',
  name_mismatch: 'Yazdığın ad atölyenin adıyla aynı değil.',
  email_taken: 'Bu e-postayla başka bir hesap var. Başka bir adres yaz.',
  daily_limit: 'Bugünkü otomatik tanıma sınırına ulaştın. Aletleri elle ekleyebilirsin.',
  monthly_limit: 'Atölyenin bu ayki otomatik tanıma hakkı doldu. Aletleri elle ekleyebilirsin.',
  too_slow: 'Aletlerin tanınması çok uzun sürdü. Tekrar dene veya elle ekle.',
  recognition_failed: 'Aletler şu an otomatik tanınamıyor. Elle ekleyebilirsin.',
  no_answer: 'Fotoğraftaki aletler anlaşılamadı. Yeniden çek veya elle ekle.',
  count_gone: 'Sayım bu arada bitirilmiş veya fotoğraf yeniden çekilmiş. Sayım ekranına dönüp bak.',
  place_exists: 'Bu adla bir yer zaten var.',
  unknown: 'Beklenmeyen bir sorun oldu. Tekrar dene.',
} as const;

export type ErrorCode = keyof typeof MESSAGES;

export class AppError extends Error {
  constructor(readonly code: ErrorCode, readonly cause?: unknown) {
    super(MESSAGES[code]);
  }
}

let watcher: ((e: unknown) => void) | null = null;
/** Beklenmeyen her hatayı ayrıca bildirir. lib/error-report.ts bağlar; buradan içe aktarılsa halka olurdu. */
export function watchErrors(listener: (e: unknown) => void) { watcher = listener; }

export function toAppError(e: unknown, fallback: ErrorCode = 'unknown'): AppError {
  if (e instanceof AppError) return e;
  const message = (e as { message?: unknown } | null)?.message;
  if (typeof message === 'string') {
    if (Object.hasOwn(MESSAGES, message)) return new AppError(message as ErrorCode, e);
    if (/network|failed to fetch|fetch failed|timed? ?out|abort/i.test(message)) {
      return new AppError('offline', e);
    }
  }
  console.warn('Beklenmeyen hata', e);
  watcher?.(e);
  return new AppError(fallback, e);
}
