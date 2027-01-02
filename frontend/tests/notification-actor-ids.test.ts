import { expect, test } from 'bun:test'
import { notificationActorIds } from '../src/platform/notificationActorIds'

test('system notifications without actors do not crash the notification page', () => {
  expect(notificationActorIds([
    { actors: [] },
    { actors: [null] },
    {},
  ])).toEqual([])
})

test('notification actor IDs are unique, sorted, and ignore missing IDs', () => {
  expect(notificationActorIds([
    { actors: [{ id: 'user-b' }] },
    { actors: [{ id: 'user-a' }] },
    { actors: [{ id: 'user-b' }] },
    { actors: [{ id: null }] },
  ])).toEqual(['user-a', 'user-b'])
})
