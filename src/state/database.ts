import type { Peaks } from '../audio/peaks'
import type { Source, Track } from './types'

// Projects live in IndexedDB, the browser's own database on this computer. Song files are
// kept apart from the project, so that saving an edit writes a few kilobytes, not the songs.

export interface SavedProject {
  id: string
  /** Null until the person names it. */
  name: string | null
  savedAt: number
  tracks: Track[]
  tempo: number
  sources: Record<string, Omit<Source, 'peaks'>>
}

export interface SavedSong {
  id: string
  projectId: string
  /** The file as it was loaded, much smaller than the decoded audio. */
  file: Blob
  peaks: Peaks
}

let opening: Promise<IDBDatabase> | null = null

function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('mashupdj', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('projects', { keyPath: 'id' })
      request.result.createObjectStore('songs', { keyPath: 'id' }).createIndex('projectId', 'projectId')
    }
    request.onsuccess = () => {
      const db = request.result
      const forget = () => {
        db.close()
        opening = null
      }
      db.onversionchange = forget
      db.onclose = forget
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  }).catch((error) => {
    opening = null
    throw error
  })
  return opening
}

type Stores = { projects: IDBObjectStore; songs: IDBObjectStore }

/** Runs `work` so that either all of it is stored or, if anything fails, none of it. */
async function transact<T>(mode: IDBTransactionMode, work: (stores: Stores) => T): Promise<T> {
  const db = await database()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(['projects', 'songs'], mode)
    transaction.oncomplete = () => resolve(result)
    transaction.onabort = () => reject(transaction.error ?? new Error('Storage failed'))
    const result = work({ projects: transaction.objectStore('projects'), songs: transaction.objectStore('songs') })
  })
}

/** Stores the project, adds songs that are new, and removes those it no longer uses. */
export function writeProject(project: SavedProject, song: (id: string) => Omit<SavedSong, 'id' | 'projectId'>) {
  return transact('readwrite', ({ projects, songs }) => {
    projects.put(project)
    const stored = songs.index('projectId').getAllKeys(project.id)
    stored.onsuccess = () => {
      const used = Object.keys(project.sources)
      for (const id of stored.result) if (!used.includes(id as string)) songs.delete(id)
      for (const id of used) if (!stored.result.includes(id)) songs.put({ ...song(id), id, projectId: project.id })
    }
  })
}

export async function readProject(id: string) {
  const { project, songs } = await transact('readonly', (stores) => ({
    project: stores.projects.get(id) as IDBRequest<SavedProject | undefined>,
    songs: stores.songs.index('projectId').getAll(id) as IDBRequest<SavedSong[]>,
  }))
  return project.result && { project: project.result, songs: songs.result }
}

export async function listProjects(): Promise<SavedProject[]> {
  const all = await transact('readonly', ({ projects }) => projects.getAll() as IDBRequest<SavedProject[]>)
  return all.result.sort((a, b) => b.savedAt - a.savedAt)
}

export function removeProject(id: string) {
  return transact('readwrite', ({ projects, songs }) => {
    projects.delete(id)
    const stored = songs.index('projectId').getAllKeys(id)
    stored.onsuccess = () => stored.result.forEach((key) => songs.delete(key))
  })
}
