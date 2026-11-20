/**
 * Shared by the theme store (use-theme.ts) and the apps' index.html: the
 * storage key and an inline script that applies the saved theme before the
 * first paint, so a dark-mode visitor never sees a white flash.
 */
export const THEME_STORAGE_KEY = 'mitome-theme';
export const DARK_QUERY = '(prefers-color-scheme: dark)';

export const THEME_BOOT_SCRIPT = `(()=>{try{var c=localStorage.getItem('${THEME_STORAGE_KEY}');var d=c==='dark'||(c!=='light'&&matchMedia('${DARK_QUERY}').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light'}catch(e){}})()`;
