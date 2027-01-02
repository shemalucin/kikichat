import type { Sticker } from './Stories'

export type StoryMediaStatus = 'empty' | 'loading' | 'ready' | 'error'

/** Music keeps playing as audio, but no automatic song card is overlaid on stories. */
export function visibleStoryStickers(stickers: readonly Sticker[]): Sticker[] {
  return stickers.filter((sticker) => sticker.type !== 'music')
}

export function storyMediaFallbackMessage(status: StoryMediaStatus, failed = false): string {
  if (failed || status === 'error') return 'Story media unavailable'
  if (status === 'empty' || status === 'loading') return 'Loading story media…'
  return ''
}
