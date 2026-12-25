import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import TrainerApp from './components/TrainerApp.tsx';
import './index.css';

const isTrainerRoute =
  typeof window !== 'undefined' && window.location.pathname.startsWith('/trainer');

createRoot(document.getElementById('root')!).render(isTrainerRoute ? <TrainerApp /> : <App />);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
