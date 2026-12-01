import type { Metadata } from 'next';
import { Chakra_Petch, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const chakraPetch = Chakra_Petch({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
});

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
    <html
      lang="en"
      className={`${chakraPetch.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#0b1014] text-[#edf2f4] font-sans antialiased overflow-hidden select-none"
      >
        {children}
      </body>
    </html>
  );
}
