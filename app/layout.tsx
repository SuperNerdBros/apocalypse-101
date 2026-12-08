import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'The Last Recruits: Apocalypse 101',
  description:
    '3D pixel-art diorama tower defense, RTS, and direct-control coastal survival game with combined-arms carrier operations.',
  openGraph: {
    title: 'The Last Recruits: Apocalypse 101',
    description:
      'Fortify a coastal boot camp by day, hold back night hordes, and direct combined-arms fire support in 3D.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'The Last Recruits: Apocalypse 101',
    description:
      'Fortify a coastal boot camp by day, hold back night hordes, and direct combined-arms fire support in 3D.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Chakra+Petch:wght@500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="bg-[#0b1014] text-[#edf2f4] font-sans antialiased overflow-hidden select-none"
      >
        {children}
      </body>
    </html>
  );
}
