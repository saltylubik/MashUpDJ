import type { Ref } from 'react'

/** The hidden control behind every "choose a file" button. */
export function FileInput({ ref, label, onFiles }: { ref: Ref<HTMLInputElement>; label: string; onFiles: (files: File[]) => void }) {
  return (
    <input
      ref={ref}
      type="file"
      accept="audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus"
      multiple
      hidden
      aria-label={label}
      onChange={(event) => {
        onFiles([...(event.target.files ?? [])])
        event.target.value = '' // lets the same file be picked again
      }}
    />
  )
}
