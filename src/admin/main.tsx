import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { exposeMotionTokens } from '../animations/tokens.ts'
import { App } from './App.tsx'
import '../styles/base.css'
import './admin.css'

exposeMotionTokens(document.documentElement)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
