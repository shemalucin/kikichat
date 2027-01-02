export type StoryMediaStatus = 'empty' | 'loading' | 'ready' | 'error'

/** Music keeps playing as audio, but no song card is overlaid on stories. */
export function visibleStoryStickers<T extends { type: string }>(stickers: readonly T[]): T[] {
  return stickers.filter((sticker) => sticker.type !== 'music')
}

export function storyMediaFallbackMessage(status: StoryMediaStatus, failed = false): string {
  if (failed || status === 'error') return 'Story media unavailable'
  if (status === 'empty' || status === 'loading') return 'Loading story media…'
  return ''
}
