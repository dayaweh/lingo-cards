import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/bricolage-grotesque'
import './styles.css'
import { VoiceProof } from './VoiceProof'

createRoot(document.getElementById('root')!).render(<StrictMode><VoiceProof /></StrictMode>)
