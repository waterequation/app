import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Toasts } from './ui';
import './styles.css';

createRoot(document.getElementById('root')!).render(<Toasts><App /></Toasts>);
