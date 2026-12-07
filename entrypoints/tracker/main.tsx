import React from 'react';
import { createRoot } from 'react-dom/client';
import TrackerApp from '../../src/tracker/TrackerApp';
import '../../src/sidepanel/styles/panel.css';
import '../../src/tracker/tracker.css';

createRoot(document.getElementById('app')!).render(
  <React.StrictMode>
    <TrackerApp />
  </React.StrictMode>,
);
