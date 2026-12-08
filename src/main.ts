import './ui/style.css';
import { detectLang, setLang, t } from './core/i18n';
import { loadSettings } from './sim/save';
import { App } from './app';

setLang(loadSettings().lang ?? detectLang());
const loading = document.getElementById('loading');
if (loading) {
  loading.innerHTML = '<div style="text-align:center"><div class="loading-label"></div><div class="loading-bar"><i></i></div></div>';
  loading.querySelector('.loading-label')!.textContent = t('ui.loading');
}

// Let the loading screen paint before the world is built.
requestAnimationFrame(() =>
  setTimeout(() => {
    const app = new App();
    // Handy for debugging in the browser console.
    (window as unknown as { app: App }).app = app;
  }, 30),
);
