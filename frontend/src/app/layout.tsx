import '../styles/global.css';
import SiteBehavior from '../features/home/SiteBehavior';

export const viewport = { themeColor: '#161616' };
export const metadata = {
  metadataBase: new URL(process.env.PUBLIC_URL || 'http://localhost:8000'),
  icons: { icon: '/favicon.svg' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.add('js')" }} />
      </head>
      <body>
        {children}
        <SiteBehavior />
      </body>
    </html>
  );
}
