/** Відповіді сервера мовою програми. Сервер пояснює українською, а код помилки однаковий для всіх мов. */
import { t } from '@app/lang'
import type { ErrorCode } from '@app/sync'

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
  server: 'Something broke on the server. The data on this device is safe.',
}
export const serverSays = (code: ErrorCode, message: string): string => t(message, EN[code] ?? message)
