import React from 'react';
import { createRoot } from 'react-dom/client';
import App from '../../src/sidepanel/App';
import '../../src/sidepanel/styles/panel.css';

createRoot(document.getElementById('app')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
