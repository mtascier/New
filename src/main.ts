import './ui/style.css';
import { detectLang, setLang } from './core/i18n';
import { loadSettings } from './sim/save';
import { App } from './app';

setLang(loadSettings().lang ?? detectLang());
const app = new App();
// Handy for debugging in the browser console.
(window as unknown as { app: App }).app = app;
