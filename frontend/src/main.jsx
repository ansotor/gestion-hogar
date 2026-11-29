import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SesionProvider } from './core/sesion.jsx'
import App from './App.jsx'
import './index.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <SesionProvider>
      <App />
    </SesionProvider>
  </StrictMode>,
)
