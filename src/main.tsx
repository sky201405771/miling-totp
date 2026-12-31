import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import App from './App';
import { isElectron, isNativePlatform } from './lib/platform';
import { applyTheme, readUiPrefs, resolveTheme } from './lib/theme';

applyTheme(resolveTheme(readUiPrefs().theme));

if (isElectron()) {
  document.documentElement.dataset.electron = 'true';
  if (window.miling?.framelessTitlebar) {
    document.documentElement.dataset.customTitlebar = 'true';
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// PWA 离线缓存只用于网页版；桌面端与原生 App 自带本地资源
if ('serviceWorker' in navigator && !isElectron() && !isNativePlatform()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      /* 某些内嵌浏览器或非 HTTPS 环境不支持 Service Worker，不影响核心功能 */
    });
  });
}
