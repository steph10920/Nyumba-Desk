import Sign from './pages/Sign.jsx'
const signToken = new URLSearchParams(window.location.search).get('sign')
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './native.js'
import './popups.js'
import App from './App.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {signToken ? <Sign token={signToken} /> : <App />}
  </StrictMode>,
)
