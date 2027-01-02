import { expect, test } from 'bun:test'
import { storyMediaFallbackMessage, visibleStoryStickers } from '../src/platform/stories/presentation'

test('hides song cards but keeps poll and text stickers', () => {
  const stickers = [
    { id: 'music', type: 'music' as const, x: 50, y: 12, text: '' },
    { id: 'poll', type: 'poll' as const, x: 50, y: 50, text: 'Which?' },
    { id: 'caption', type: 'text' as const, x: 50, y: 70, text: 'Hello' },
  ]
  expect(visibleStoryStickers(stickers).map((sticker) => sticker.id)).toEqual(['poll', 'caption'])
})

test('shows a clean loading or failure state instead of the gradient placeholder', () => {
  expect(storyMediaFallbackMessage('loading')).toBe('Loading story media…')
  expect(storyMediaFallbackMessage('error')).toBe('Story media unavailable')
  expect(storyMediaFallbackMessage('ready')).toBe('')
  expect(storyMediaFallbackMessage('ready', true)).toBe('Story media unavailable')
})
