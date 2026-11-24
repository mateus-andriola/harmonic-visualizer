import './globals.css';
import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'Harmonic — Music visualized', description: 'Explore the mathematics inside sound.' };
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
