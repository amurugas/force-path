import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';

const siteUrl = 'https://force-path-diaphragm.lifeisvr.chatgpt.site';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'Force Path — Diaphragm Mechanics Made Visible',
  description:
    'A transparent calculator for distributing user-supplied inertial force through a user-confirmed rigid diaphragm.',
  openGraph: {
    title: 'Force Path',
    description: 'Rigid-diaphragm mechanics, made visible.',
    type: 'website',
    url: siteUrl,
    siteName: 'Force Path',
    images: [
      {
        url: `${siteUrl}/og.png`,
        width: 1740,
        height: 870,
        alt: 'Force Path structural plan showing center of mass, center of rigidity, and force arrows',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Force Path',
    description: 'Rigid-diaphragm mechanics, made visible.',
    images: [`${siteUrl}/og.png`],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
