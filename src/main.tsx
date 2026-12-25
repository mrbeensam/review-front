import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { exposeMotionTokens } from './animations/tokens.ts'
import './styles/base.css'
import './styles/layout.css'
import './styles/sections.css'
import './styles/player.css'
import './styles/opening.css'

exposeMotionTokens(document.documentElement)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
