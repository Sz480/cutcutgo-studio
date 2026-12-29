import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './assets/main.css'
import { applyTheme, loadThemeMode } from './theme'
import { migrateStorage } from './storageMigration'

// settings of the app's former name (CutCutGo Studio) are taken over once
migrateStorage()
// before the first paint, so a light page does not flash dark
applyTheme(loadThemeMode())

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
