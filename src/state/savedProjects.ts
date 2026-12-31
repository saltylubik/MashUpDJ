import { engine } from '../audio/engine'
import { decodeAudio, getFile, keepAudio } from '../audio/sources'
import { createStore } from './createStore'
import { listProjects, readProject, removeProject, writeProject, type SavedProject } from './database'
import { emptyProject } from './project'
import { dismissAutoMash } from './runAutoMash'
import { selectClip } from './selection'
import { getProject, openProject, subscribe } from './store'
import type { Project, Source } from './types'

/** How long after an edit it is saved. Quick edits in a row are saved together. */
const SAVE_DELAY = 400
const LAST = 'mashupdj last project'

/** The project being edited. `release` lets other tabs open it. */
let current = { id: crypto.randomUUID() as string, release: () => {} }
/** What was last written, or never needs writing. */
let written: Project = getProject()
let writtenName: string | null = null
let timer = 0

const name = createStore<string | null>(null)
const failed = createStore(false)
const starting = createStore(true)
/** Why the last mashup did not come back. */
const startProblem = createStore<string | null>(null)
const list = createStore<SavedProject[]>([])

export const useProjectName = name.use
export const getProjectName = name.get
export const useSaveFailed = failed.use
export const useStarting = starting.use
export const useStartProblem = startProblem.use
export const useSavedProjects = list.use
export const currentId = () => current.id

export function titleOf(name: string | null, sources: Record<string, { name: string }>): string {
  return name ?? (Object.values(sources).map((s) => s.name).join(' + ') || 'Untitled mashup')
}

const unsaved = () => getProject() !== written || name.get() !== writtenName

/** One tab at a time may edit a project, or two tabs would overwrite each other's work. */
function claim(id: string): Promise<(() => void) | null> {
  return new Promise((resolve) => {
    // A page being reloaded can hold on to its project for a moment.
    const options = { signal: AbortSignal.timeout(1000) }
    navigator.locks
      .request(`mashupdj ${id}`, options, () => new Promise<void>((release) => resolve(release)))
      .catch(() => resolve(null))
  })
}

// Saving

function scheduleSave() {
  if (!unsaved()) return
  clearTimeout(timer)
  timer = window.setTimeout(() => void save(), SAVE_DELAY)
}

let queue: Promise<unknown> = Promise.resolve()

/** Writes what has changed. Resolves to false if the browser couldn't store it. */
export function save(): Promise<boolean> {
  clearTimeout(timer)
  const saving = queue.then(async () => {
    if (!unsaved()) return true
    const project = getProject()
    const title = name.get()
    const { tracks, tempo } = project
    // Nothing worth keeping yet: a project is first stored once it has a song.
    if (written.tracks.every((t) => t.clips.length === 0) && Object.keys(project.sources).length === 0) return true
    const sources = Object.fromEntries(
      Object.entries(project.sources).map(([id, { peaks: _, ...source }]) => [id, source]),
    )
    try {
      await writeProject({ id: current.id, name: title, savedAt: Date.now(), tracks, tempo, sources }, (id) => ({
        file: getFile(id)!,
        peaks: project.sources[id].peaks,
      }))
    } catch (error) {
      console.error('Could not save the project', error)
      failed.set(true)
      return false
    }
    written = project
    writtenName = title
    failed.set(false)
    remember(current.id)
    return true
  })
  queue = saving
  return saving
}

/** Reopens this project next time: first choice for this tab, then for a new one. */
function remember(id: string) {
  sessionStorage.setItem(LAST, id)
  if (localStorage.getItem(LAST) !== id) {
    localStorage.setItem(LAST, id)
    // Asks the browser not to clear projects when the disk runs low.
    void navigator.storage?.persist?.()
  }
}

export function rename(title: string) {
  name.set(title.trim() || null)
  scheduleSave()
}

// Switching. Each returns a message if it could not be done.

function show(id: string, release: () => void, project: Project, title: string | null) {
  engine.pause()
  engine.seek(0)
  selectClip(null)
  dismissAutoMash()
  current.release()
  current = { id, release }
  written = project
  writtenName = title
  name.set(title)
  failed.set(false)
  startProblem.set(null)
  openProject(project)
}

const CANT_SAVE = 'The open mashup couldn’t be saved, so it stays open. Your browser may be out of space.'

export async function startNew(): Promise<string | null> {
  if (!(await save())) return CANT_SAVE
  await showEmpty()
  return null
}

async function showEmpty() {
  sessionStorage.setItem(LAST, '') // so a reload stays here rather than going back
  const id = crypto.randomUUID()
  show(id, (await claim(id)) ?? (() => {}), emptyProject(), null)
}

export async function open(id: string, what = 'That mashup'): Promise<string | null> {
  if (id === current.id) return null
  if (!(await save())) return CANT_SAVE
  const release = await claim(id)
  if (!release) return `${what} is open in another tab.`
  try {
    const saved = await readProject(id)
    if (!saved) throw new Error('No such project')
    const { tracks, tempo } = saved.project
    const sources: Record<string, Source> = {}
    const audio: [string, AudioBuffer, Blob][] = []
    for (const [sourceId, source] of Object.entries(saved.project.sources)) {
      const song = saved.songs.find((s) => s.id === sourceId)
      if (!song) throw new Error(`The song ${source.name} is missing`)
      sources[sourceId] = { ...source, peaks: song.peaks }
      audio.push([sourceId, await decodeAudio(await song.file.arrayBuffer()), song.file])
    }
    for (const song of audio) keepAudio(...song)
    show(id, release, { tracks, tempo, sources }, saved.project.name)
    remember(id)
    return null
  } catch (error) {
    console.error('Could not open the project', error)
    release()
    return `${what} couldn’t be opened. It hasn’t been changed.`
  }
}

export async function remove(id: string): Promise<string | null> {
  const open = id === current.id
  const release = open ? null : await claim(id)
  if (!open && !release) return 'That mashup is open in another tab.'
  try {
    clearTimeout(timer)
    await queue
    await removeProject(id)
    if (localStorage.getItem(LAST) === id) localStorage.removeItem(LAST)
    if (open) await showEmpty()
    return null
  } catch (error) {
    console.error('Could not delete the project', error)
    return 'That mashup couldn’t be deleted.'
  } finally {
    release?.()
    await refreshList()
  }
}

export async function refreshList() {
  try {
    list.set(await listProjects())
  } catch (error) {
    console.error('Could not list projects', error)
  }
}

/** Runs once when the page opens, and brings back the last mashup. */
export async function start() {
  try {
    current.release = (await claim(current.id)) ?? current.release
    const last = sessionStorage.getItem(LAST) ?? localStorage.getItem(LAST)
    if (last) startProblem.set(await open(last, 'Your last mashup'))
  } catch (error) {
    console.error('This browser doesn’t allow saving', error)
    startProblem.set('This browser isn’t letting the app save. Export your mashup to keep it.')
  }
  starting.set(false)
  subscribe(scheduleSave)
  // Leaving the tab is often the last chance to save.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void save()
  })
  window.addEventListener('beforeunload', (event) => {
    if (!unsaved() || Object.keys(getProject().sources).length === 0) return
    void save()
    event.preventDefault()
  })
}
