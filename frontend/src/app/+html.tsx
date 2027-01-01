import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

const worker = `
if ('serviceWorker' in navigator && location.port !== '8081') {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}`;

// Pilihan tema dipasang sebelum halaman digambar supaya tidak berkedip.
const theme = `
try {
  var c = localStorage.getItem('tema');
  document.documentElement.setAttribute('data-theme', c || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
} catch (e) {}`;

const base = `
body { background: #F8F2D8; }
[data-theme=dark] body { background: #0B0066; }`;

export default function Root({ children }: PropsWithChildren) {
  const { headNodes, bodyNodes, htmlAttributes, bodyAttributes } = useServerDocumentContext();
  return (
    <html lang="id" suppressHydrationWarning {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#F8F2D8" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0B0066" media="(prefers-color-scheme: dark)" />
        <meta name="color-scheme" content="light dark" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: base }} />
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        <script dangerouslySetInnerHTML={{ __html: worker }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
