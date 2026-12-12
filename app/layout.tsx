import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

// The gym app's typeface.
const inter = Inter({ variable: '--font-inter', subsets: ['latin'] });

export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_APP_NAME || 'ASP Manager',
  description: 'After School Program Pick-Up Management System',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`asp-root ${inter.variable}`}>{children}</body>
    </html>
  );
}
