/** Звук програми. Самі звуки й гучність належать packages/cards, тут лише короткий шлях до них. */
import type { CardSound, SoundName, SoundOptions } from '@app/cards'

let out: CardSound | null = null
export const sound = {
  use(s: CardSound | null): void { out = s },
  play: (name: SoundName, o?: SoundOptions): void => out?.play(name, o),
}
