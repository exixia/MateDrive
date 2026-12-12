import type { Metadata, Viewport } from 'next'
import './globals.css'
import PWARegister from '@/components/PWARegister'
import { PreferencesProvider } from '@/components/PreferencesProvider'
import { ThemeProvider } from '@/components/ThemeProvider'
import { withBasePath } from '@/lib/base-path'
import { getLocaleMeta } from '@/lib/i18n/config'
import { getInitialPreferencesPayload } from '@/lib/preferences-server'

export const metadata: Metadata = {
  title: 'MateDrive',
  description: '轻量级本地化 TeslaMate 移动端面板',
  applicationName: 'MateDrive',
  manifest: withBasePath('/api/manifest'),
  appleWebApp: {
    capable: true,
    title: 'MateDrive',
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: withBasePath('/logo.svg'), type: 'image/svg+xml' },
      { url: withBasePath('/icon-192.png'), sizes: '192x192', type: 'image/png' },
      { url: withBasePath('/icon-512.png'), sizes: '512x512', type: 'image/png' },
    ],
    shortcut: withBasePath('/logo.svg'),
    apple: [{ url: withBasePath('/apple-touch-icon.png'), sizes: '180x180', type: 'image/png' }],
  },
  formatDetection: {
    telephone: false,
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F7F8FA' },
    { media: '(prefers-color-scheme: dark)', color: '#111318' },
  ],
}

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('matedrive_theme');if(t!=='dark'&&t!=='light'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.setAttribute('data-theme',t);if(t==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}document.cookie='md_theme='+t+';path=/;max-age=31536000;samesite=lax';var c=t==='dark'?'#111318':'#F7F8FA';var ms=document.querySelectorAll('meta[name="theme-color"]');if(ms.length){for(var i=0;i<ms.length;i++){ms[i].removeAttribute('media');ms[i].setAttribute('content',c);}}else{var m=document.createElement('meta');m.name='theme-color';m.content=c;document.head.appendChild(m);}}catch(e){}})();`

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const initialPreferences = await getInitialPreferencesPayload()
  const langAttr = getLocaleMeta(initialPreferences.locale).bcp47

  return (
    <html lang={langAttr} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          <PreferencesProvider initial={initialPreferences}>{children}</PreferencesProvider>
        </ThemeProvider>
        <PWARegister />
      </body>
    </html>
  )
}
