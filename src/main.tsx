import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installFirebaseFetchTracker} from './utils/firebaseQuota.ts';

installFirebaseFetchTracker();

createRoot(document.getElementById('root')!).render(<App />);
