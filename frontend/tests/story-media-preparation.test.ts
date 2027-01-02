import { afterEach, expect, test } from 'bun:test'
import { prepareDecodedStoryMedia, storyVideoPoster } from '../src/platform/stories/mediaPreparation'

const originalWindow = globalThis.window
const originalImage = globalThis.Image
const originalDocument = globalThis.document
let timeoutCallback: (() => void) | undefined
Object.assign(globalThis, { window: {
  setTimeout: (callback: () => void) => { timeoutCallback = callback; return 1 },
  clearTimeout: () => {},
} })
afterEach(() => { Object.assign(globalThis, { Image: originalImage, document: originalDocument }) })

function imageMock(fails = false) {
  let count = 0
  Object.assign(globalThis, { Image: class {
    onload?: () => void
    onerror?: () => void
    constructor() { count++ }
    set src(_value: string) { queueMicrotask(() => fails ? this.onerror?.() : this.onload?.()) }
    decode() { return Promise.resolve() }
  } })
  return () => count
}

test('an actual decoded image is reused instead of reopening a loading placeholder', async () => {
  const count = imageMock()
  const src = 'https://media.example/clear-image.jpg'
  expect(await prepareDecodedStoryMedia(src, 'image')).toEqual({ src })
  expect(await prepareDecodedStoryMedia(src, 'image')).toEqual({ src })
  expect(count()).toBe(1)
})

test('an unavailable story image does not count as ready and can be retried', async () => {
  const src = 'https://media.example/retry-image.jpg'
  imageMock(true)
  await expect(prepareDecodedStoryMedia(src, 'image')).rejects.toThrow('Story image unavailable.')
  imageMock()
  expect(await prepareDecodedStoryMedia(src, 'image')).toEqual({ src })
})

function videoMock() {
  const video = new EventTarget() as EventTarget & Record<string, any>
  video.readyState = 0
  video.videoWidth = 900
  video.videoHeight = 1600
  video.removeAttribute = () => {}
  video.load = () => {}
  Object.assign(globalThis, { document: {
    createElement: (tag: string) => tag === 'video' ? video : {
      getContext: () => ({ drawImage: () => {} }),
      toDataURL: () => 'data:image/jpeg;base64,actual-video-frame',
    },
  } })
  return video
}

test('a video is ready only after a decoded frame and its card uses that real frame', async () => {
  const video = videoMock()
  const src = 'https://media.example/real-story.mp4'
  let ready = false
  const result = prepareDecodedStoryMedia(src, 'video').then((asset) => { ready = true; return asset })
  video.dispatchEvent(new Event('loadedmetadata'))
  await Promise.resolve()
  expect(ready).toBe(false)
  video.readyState = 2
  video.dispatchEvent(new Event('loadeddata'))
  expect((await result).poster).toBe('data:image/jpeg;base64,actual-video-frame')
  expect(storyVideoPoster(src)).toBe('data:image/jpeg;base64,actual-video-frame')
})

test('a failed video is never opened as a ready black story', async () => {
  const video = videoMock()
  const result = prepareDecodedStoryMedia('https://media.example/broken.mp4', 'video')
  video.dispatchEvent(new Event('error'))
  await expect(result).rejects.toThrow('Story video unavailable.')
})

test('a stalled video times out as an error, not as a successful preload', async () => {
  videoMock()
  const result = prepareDecodedStoryMedia('https://media.example/stalled.mp4', 'video')
  timeoutCallback!()
  await expect(result).rejects.toThrow('Story media took too long to load.')
})

// Other test files must retain their normal environment.
import { afterAll } from 'bun:test'
afterAll(() => { Object.assign(globalThis, { window: originalWindow, Image: originalImage, document: originalDocument }) })
