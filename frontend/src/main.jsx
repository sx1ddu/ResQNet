import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { AppProviders } from './app/AppProviders.jsx';
import { registerMapServiceWorker } from './utils/offlineMap.js';
import './styles/index.css';

registerMapServiceWorker();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </React.StrictMode>
);
