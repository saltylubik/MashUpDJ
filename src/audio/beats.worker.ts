import { detectBeats } from './beats'

// Runs in the background, because finding the beats takes up to a second.
self.onmessage = (event: MessageEvent<Float32Array>) => self.postMessage(detectBeats(event.data))
