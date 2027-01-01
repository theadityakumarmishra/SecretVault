import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './tailwind.css';
import './styles.css';
import './typography.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <div className="min-h-screen">
      <App />
    </div>
  </React.StrictMode>,
);
