# MashUpDJ

A web app for layering songs into mashups. Everything runs in the browser: songs are never uploaded.

Try it at **https://saltylubik.github.io/MashUpDJ/**

## Run it

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install     # once, and again when packages change
npm run dev     # starts the app at http://localhost:5173
```

`npm test` runs the tests. `npm run build` makes the finished site in `dist/`, a folder of plain
files that any web host can serve. Every change to `main` is tested and published to GitHub Pages by
`.github/workflows/publish.yml`.

## What works today

- Add and remove any number of tracks
- Load a song by choosing a file or dropping it on a track (several files at once make several tracks)
- See waveforms, zoom, and drag songs along the timeline or nudge them with the arrow keys
- Set each track's volume, mute or solo it, and play everything in sync
- Split songs at the playhead, trim their edges, fade them in and out, and delete pieces
- Find each song's tempo, change it without changing the pitch, and shift the key
- Match a song to the mashup's tempo, and snap songs, cuts and trims to the beat
- Auto mashup: arranges the loaded songs into a mashup you can keep editing
- Export the mashup as MP3, WAV or FLAC, and as M4A or OGG where the browser can write them
- Saves mashups in the browser as you work, and brings the last one back
- Undo and redo
- A demo mashup with a short tour, only downloaded when someone opens it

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
- **Tempo and key.** A track with a changed tempo or key plays a converted copy of its song, made
  in the background in a few seconds with [Signalsmith Stretch](https://signalsmith-audio.co.uk/code/stretch/)
  (MIT licence). The copy takes as much memory as the song.
- **Beats.** `src/audio/beats.ts` looks for the steady pulse that fits the whole song best. It
  expects a constant tempo, so live recordings may need correcting by hand.
- **Auto mashup.** `src/audio/songMap.ts` divides each song into blocks of 8 bars and estimates each
  block's bass, notes and singing. `src/state/autoMash.ts` then tries many orders of those blocks and
  scores them: matching notes and songs that run on count in favour, two singers at once count
  against. Only one song keeps its bass at a time. The singing estimate is a rule of thumb, and
  songs can't be separated into voice and instruments.
- **Waveforms.** Drawn from a small summary of each song, and only for the part on screen.
- **Limiter.** Loud songs added together would distort, so the mix passes through a limiter.
- **Saved projects.** Each change is saved to IndexedDB, the browser's own database, together with the
  original song files (`src/state/database.ts`). Nothing leaves the computer. A project can be open
  in one tab at a time, so two tabs can't overwrite each other. Browsers may clear this storage,
  Safari after a week without visits, so it is no replacement for an export.
- **Export.** `src/audio/mixdown.ts` plays the project into memory with the same scheduling code as
  playback, so the file matches what you hear. If a peak is still too loud for a file, the whole mix
  is turned down slightly. [Mediabunny](https://mediabunny.dev) (MPL-2.0) then writes the file, using
  its builds of LAME for MP3 (LGPL) and libFLAC for FLAC. They are only downloaded when exporting.

## Songs and copyright

This repository is public, so git ignores `demo-input/` and audio files. The exceptions are the openly
licensed songs in `public/demo/` and `songs/`. Their credits are in [songs/README.md](songs/README.md), and
those of the demo also in the app.

## Licence

The code is under the [MIT License](LICENSE). The songs in `public/demo/` and `songs/` are not: they
stay under their artists' Creative Commons licences, listed in [songs/README.md](songs/README.md).
