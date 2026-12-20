import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/orbitron/wght.css'
import './styles.css'
import App from './App'

// Ask the browser not to clear the log when the phone runs low on space.
navigator.storage?.persist?.().catch(() => {})

createRoot(document.getElementById('root')).render(<App />)
