import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Header } from './components/layout/Header';
import { Sidebar } from './components/layout/Sidebar';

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
      <body className={inter.variable}>
        {/* As in the gym app: the bar across the top, then the navy sidebar beside the page. */}
        <div className="flex h-screen flex-col overflow-hidden">
          <Header />
          <div className="flex flex-1 overflow-hidden">
            <Sidebar />
            <main className="flex-1 overflow-y-auto px-4 py-6 md:px-8 lg:px-10">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
