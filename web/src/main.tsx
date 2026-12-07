import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { installDemoRuntime } from './lib/demoMock'
import App from './App.tsx'

installDemoRuntime();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
