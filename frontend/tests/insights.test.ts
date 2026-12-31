import { expect, test } from 'bun:test'
import { contentImages, filterContent, growthLabel, inSection, sectionForKind, sharePercent, type InsightContent } from '../src/platform/insights'

const item = (over: Partial<InsightContent>): InsightContent => ({
  id: 'x', content_type: 'post', kind: 'image', media_type: 'image', caption: '', created_at: '2026-12-30T10:00:00Z',
  thumbnail_url: 'https://cdn.test/photo.jpg', artwork_url: null,
  views: 0, reach: 0, period_views: 0, period_reach: 0, likes: 0, comments: 0, shares: 0, saves: 0, ...over,
})

const songPhoto = item({ id: 's1', kind: 'song', media_type: 'image', artwork_url: 'https://cdn.test/cover.jpg' })
const songVideo = item({ id: 's2', kind: 'song', media_type: 'video', thumbnail_url: 'https://cdn.test/poster.jpg', artwork_url: 'https://cdn.test/cover2.jpg' })
const photo = item({ id: 'p1' })
const video = item({ id: 'v1', kind: 'video', media_type: 'video', thumbnail_url: 'https://cdn.test/v.jpg' })
const story = item({ id: 'st1', content_type: 'story', kind: 'story', media_type: 'image', thumbnail_url: 'alice/story.jpg' })

test('Songs rows show the song cover and the post image; Images and Videos rows hide the song cover', () => {
  expect(contentImages(songPhoto, 'songs')).toEqual({ artwork: 'https://cdn.test/cover.jpg', media: 'https://cdn.test/photo.jpg' })
  expect(contentImages(songPhoto, 'all')).toEqual({ artwork: 'https://cdn.test/cover.jpg', media: 'https://cdn.test/photo.jpg' })
  expect(contentImages(songPhoto, 'images')).toEqual({ artwork: null, media: 'https://cdn.test/photo.jpg' })
  expect(contentImages(songPhoto, 'videos')).toEqual({ artwork: null, media: 'https://cdn.test/photo.jpg' })
  expect(contentImages(songVideo, 'videos')).toEqual({ artwork: null, media: 'https://cdn.test/poster.jpg' })
  expect(contentImages(video, 'all')).toEqual({ artwork: null, media: 'https://cdn.test/v.jpg' })
  expect(contentImages(photo, 'songs')).toEqual({ artwork: null, media: 'https://cdn.test/photo.jpg' })
})

test('a song uploaded without artwork still shows its post image', () => {
  expect(contentImages({ kind: 'song', thumbnail_url: 'https://cdn.test/img.jpg', artwork_url: null }, 'songs')).toEqual({ artwork: null, media: 'https://cdn.test/img.jpg' })
})

test('content sections filter by media while song posts stay visible under Images and Videos', () => {
  const all = [songPhoto, songVideo, photo, video, story]
  expect(filterContent(all, 'all').map((x) => x.id)).toEqual(['s1', 's2', 'p1', 'v1', 'st1'])
  expect(filterContent(all, 'stories').map((x) => x.id)).toEqual(['st1'])
  expect(filterContent(all, 'images').map((x) => x.id)).toEqual(['s1', 'p1'])
  expect(filterContent(all, 'videos').map((x) => x.id)).toEqual(['s2', 'v1'])
  expect(filterContent(all, 'songs').map((x) => x.id)).toEqual(['s1', 's2'])
  expect(inSection(story, 'images')).toBe(false)
})

test('type breakdown cards select the matching content section', () => {
  expect(sectionForKind('story')).toBe('stories')
  expect(sectionForKind('image')).toBe('images')
  expect(sectionForKind('video')).toBe('videos')
  expect(sectionForKind('song')).toBe('songs')
  expect(sectionForKind('text')).toBe('all')
})

test('growth copy compares like with like and never divides by zero', () => {
  expect(growthLabel(12, 10)).toBe('+20% vs previous')
  expect(growthLabel(5, 10)).toBe('-50% vs previous')
  expect(growthLabel(4, 4)).toBe('Same as previous period')
  expect(growthLabel(3, 0)).toBe('New this period')
  expect(growthLabel(0, 0)).toBe('No views yet')
  expect(sharePercent(5, 20)).toBe(25)
  expect(sharePercent(5, 0)).toBe(0)
})
