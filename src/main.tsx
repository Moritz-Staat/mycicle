import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './solo/solo.css'
import SoloApp from './solo/SoloApp.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SoloApp />
  </StrictMode>,
)
