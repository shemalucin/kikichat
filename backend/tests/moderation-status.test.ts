import { describe, expect, test } from 'bun:test'
import { resolveModerationStatus } from '../src/lib/moderation-status.js'

describe('private message moderation delivery', () => {
  test('keeps private messages readable when the external moderation scan is unavailable', () => {
    expect(resolveModerationStatus('messages', false, true)).toBe('approved')
  })

  test('removes a private message when the moderation scan positively flags it', () => {
    expect(resolveModerationStatus('messages', true, false)).toBe('removed')
  })

  test('keeps public posts and stories in review when they could not be scanned', () => {
    expect(resolveModerationStatus('posts', false, true)).toBe('review')
    expect(resolveModerationStatus('stories', false, true)).toBe('review')
  })

  test('approves content that was successfully scanned and not flagged', () => {
    expect(resolveModerationStatus('messages', false, false)).toBe('approved')
    expect(resolveModerationStatus('posts', false, false)).toBe('approved')
  })
})
