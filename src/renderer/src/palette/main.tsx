import React from 'react'
import ReactDOM from 'react-dom/client'
import '../styles.css'
import './palette.css'
import PaletteApp from './PaletteApp'

/* 快速面板是独立渲染入口：不加载主窗口的 store，只拿主进程的搜索/保存 IPC */

function applyTheme(): void {
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

applyTheme()
window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme)

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <PaletteApp />
  </React.StrictMode>
)
