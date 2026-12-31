import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { start } from './state/savedProjects'
import { App } from './ui/App'
import './ui/styles.css'

void start()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
