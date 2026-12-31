/** Drawn on a 16 by 16 grid, in the color of the text around them. */
const paths = {
  start: <path d="M4 3v10M13 3.5v9L6.5 8z" fill="currentColor" />,
  play: <path d="M5 3v10l8-5z" fill="currentColor" />,
  pause: <path d="M5.5 3.5v9M10.5 3.5v9" strokeWidth="2.5" />,
  undo: <path d="M6 3 2.5 6.5 6 10M3 6.5h6.5a3.5 3.5 0 0 1 0 7H6" />,
  redo: <path d="m10 3 3.5 3.5L10 10M13 6.5H6.5a3.5 3.5 0 0 0 0 7H10" />,
  snap: <path d="M3 2.5v5a5 5 0 0 0 10 0v-5h-3v5a2 2 0 0 1-4 0v-5zM3 5h3M10 5h3" />,
  export: <path d="M8 2v8M4.8 7 8 10.2 11.2 7M2.5 11v2.5h11V11" />,
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3.5 8h9" />,
  close: <path d="m4 4 8 8M12 4l-8 8" />,
  sparkle: <path d="M6.5 3 8 7l4 1.5L8 10l-1.5 4L5 10 1 8.5 5 7zM12.5 1.5v4M10.5 3.5h4" />,
  split: <path d="M8 1.5v13M5.5 5 2.5 8l3 3M10.5 5l3 3-3 3" />,
  trash: <path d="M2.5 4.5h11M6 4.5v-2h4v2M4 4.5l.7 9h6.6l.7-9" />,
  folder: <path d="M2 12.5v-9h4l1.5 2H14v7z" />,
  warning: <path d="M8 2 1.5 13.5h13zM8 6.5v3M8 11.5v.1" />,
  music: <path d="M6 12V3.5l7-1.5v8.5M6 12a2 1.7 0 1 1-4 0 2 1.7 0 0 1 4 0ZM13 10.5a2 1.7 0 1 1-4 0 2 1.7 0 0 1 4 0Z" />,
}

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="icon" viewBox="0 0 16 16" aria-hidden="true">
      {paths[name]}
    </svg>
  )
}
