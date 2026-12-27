/** Відповіді сервера мовою програми. Сервер пояснює українською, а код помилки однаковий для всіх мов. */
import { t } from '@app/lang'
import { AccountError, NetworkError, RecoveryWordsError, ServerError, type ErrorCode } from '@app/sync'

const EN: Record<ErrorCode, string> = {
  'bad-request': `The request didn't make sense. Try updating the app.`,
  'not-found': 'Nothing like that here.',
  'too-large': 'Too much data at once.',
  unauthorized: `This device wasn't recognized. Sign in again.`,
  revoked: 'This device was disconnected from another one.',
  blocked: 'The owner has paused syncing. The data on this device stays.',
  forbidden: 'Only the owner can do this.',
  'rate-limited': 'Too many tries in a row. Wait a little.',
  'daily-limit': `That's enough changes for the server today. The rest will go tomorrow, and the app keeps working.`,
  'storage-full': 'The server is out of space. The app keeps working on this device.',
  clock: `This device's clock is off.`,
  'update-required': 'The app needs an update.',
  'bad-code': `There's no such code. Check that every character is there.`,
  'expired-code': 'This code has expired. Ask for a new one.',
  'used-code': 'This code has already been used. Ask for a new one.',
  'bad-recovery': 'Nothing was found for these words.',
  'too-many-devices': 'Too many devices. Disconnect one of the old ones first.',
  'too-many-people': 'There are no places left.',
  'too-many-invites': 'Too many unused invites. Cancel an old one.',
  'last-owner': `The owner can't pause themselves.`,
  'not-ready': `The server isn't set up yet: it has no owner code.`,
  'push-failed': `The notification service didn't accept it. Turn notifications off here and on again.`,
  server: 'Something broke on the server. The data on this device is safe.',
}
export const serverSays = (code: ErrorCode, message: string): string => t(message, EN[code] ?? message)

/** Чому не вийшло, словами для людини. */
export function words(e: unknown): string {
  if (e instanceof ServerError) return serverSays(e.code, e.message)
  if (e instanceof NetworkError) return t('Немає звʼязку із сервером. Спробуй ще раз, коли буде мережа.', `Can't reach the server. Try again when you're online.`)
  if (e instanceof RecoveryWordsError) return t('Якесь слово не так. Має бути дванадцять слів зі списку, у тому самому порядку.', 'One of the words is off. It should be twelve words from the list, in the same order.')
  if (e instanceof AccountError) return e.code === 'bad-code-shape' ? t('Код записано не повністю.', 'The code is incomplete.') : e.code === 'other-person' ? t('На цьому пристрої лежать дані іншої людини. Щоб увійти, їх треба стерти тут; якщо вони ще потрібні, спершу збережи копію.', `This device holds someone else's data. To sign in, it has to be erased here; if it's still needed, save a backup first.`)
    : e.code === 'unsent' ? t('Не все ще дійшло до сервера, тож стирати рано. Зачекай на мережу або збережи копію.', `Not everything has reached the server yet, so it's too early to erase. Wait for a connection or save a backup.`)
    : t('Спершу вийди на цьому пристрої.', 'Sign out on this device first.')
  return t('Не вийшло. Спробуй ще раз.', `That didn't work. Try again.`)
}
