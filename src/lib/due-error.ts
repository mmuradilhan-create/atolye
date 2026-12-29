import { AppError, toAppError } from './errors';

/**
 * Ekran yalnızca ileri zaman seçtirir. Zaman telefona göre hâlâ ilerideyken sunucu kabul etmiyorsa
 * telefonun saati yanlıştır; "ileri bir tarih seç" demek kişiyi çıkışsız bırakırdı.
 */
export function dueError(e: unknown, dueAt: Date): AppError {
  const error = toAppError(e);
  return error.code === 'due_invalid' && dueAt.getTime() > Date.now()
    ? new AppError('clock_wrong', e) : error;
}
