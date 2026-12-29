import './globals.css';
import { Providers } from './providers';

export const metadata = { title: 'SaviMane Admin', description: 'Healthy food platform admin' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
