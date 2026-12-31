# MashUpDJ

A web app for layering songs into mashups. Everything runs in the browser: songs are never uploaded.

## Run it

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install     # once, and again when packages change
npm run dev     # starts the app at http://localhost:5173
```

`npm test` runs the tests. `npm run build` makes the finished site in `dist/`, a folder of plain
files that any web host can serve.

## What works today

- Add and remove any number of tracks
- Load a song by choosing a file or dropping it on a track (several files at once make several tracks)
- See waveforms, zoom, and drag songs along the timeline or nudge them with the arrow keys
- Set each track's volume, mute or solo it, and play everything in sync
- Split songs at the playhead, trim their edges, fade them in and out, and delete pieces
- Undo and redo

| Key | Action |
| --- | --- |
| Space | Play or pause |
| S | Split at the playhead |
| Delete | Delete the selected piece |
| ← → | Nudge the selected piece by 0.01 s, or 1 s with Shift |
| ⌘Z / ⇧⌘Z (Ctrl+Z / Ctrl+Y) | Undo / redo |

## How it is put together

| Folder | What it does |
| --- | --- |
| `src/state` | The project: which tracks exist, and where each song sits. Plain data and pure functions. |
| `src/audio` | Decodes songs, summarises them for waveforms, and schedules playback. Knows nothing about React. |
| `src/ui` | What you see and click. Reads the project and asks for changes to it. |

Choices worth knowing about:

- **Sync.** Every clip is scheduled on the audio hardware's clock (`src/audio/schedule.ts`), not on
  JavaScript timers, so tracks cannot drift apart.
- **Clips.** A track holds clips, and a clip says which part of a song plays and when. Trim and split
  only change those numbers. The song itself is never modified or copied.
- **Undo.** Each change makes a new project and keeps the old one. Undo just goes back to it.
- **Memory.** A decoded song takes about 20 MB per minute in stereo, and is freed when neither a
  track nor undo needs it (undo keeps up to four removed songs). Songs are decoded one at a time.
- **Waveforms.** Drawn from a small summary of each song, and only for the part on screen.
- **Limiter.** Loud songs added together would distort, so the mix passes through a limiter.

## Songs and copyright

`demo-input/` and audio files are ignored by git, because this repository is public.
