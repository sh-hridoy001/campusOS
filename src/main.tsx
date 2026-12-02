import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import {ErrorBoundary} from './components/ErrorBoundary.tsx';
import {ToastProvider} from './components/ToastProvider.tsx';
import {LanguageProvider} from './lib/i18n.tsx';
import {ThemeProvider} from './lib/theme.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  </ErrorBoundary>,
);
