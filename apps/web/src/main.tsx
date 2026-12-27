import '@grasdouble/lufa_design-system-tokens/tokens.css';
import '@grasdouble/lufa_design-system/style.css';
import './global.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './App.tsx';
import { routeHref } from './routing.ts';
import { userStateStore } from './storage/storage.ts';

if (userStateStore.getSnapshot().isNew) window.location.replace(routeHref('setup'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
