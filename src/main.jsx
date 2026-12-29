import './update.js'
import Sign from './pages/Sign.jsx'
const signToken = new URLSearchParams(window.location.search).get('sign')
const checkToken = new URLSearchParams(window.location.search).get('check')
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './native.js'
import './popups.js'
import App from './App.jsx'
import './design.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {checkToken ? <Sign token={checkToken} report /> : signToken ? <Sign token={signToken} /> : <App />}
  </StrictMode>,
)
