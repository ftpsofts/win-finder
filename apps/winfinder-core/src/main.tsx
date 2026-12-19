import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import { App } from './App';
import { ContextMenuWindow } from './components/ContextMenuWindow';
import './index.css';

const isContextMenuWindow =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('window') === 'context-menu';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isContextMenuWindow ? <ContextMenuWindow /> : <App />}
  </React.StrictMode>,
);
