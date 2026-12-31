import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@galera/ui/safe-area.css';
import './style.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
