import localFont from 'next/font/local';

export const montserrat = localFont({
  src: [
    { path: '../../public/fonts/Montserrat-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../../public/fonts/Montserrat-SemiBold.woff2', weight: '600', style: 'normal' },
    { path: '../../public/fonts/Montserrat-Bold.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-body',
  display: 'swap',
});

export const montserratDisplay = localFont({
  src: [
    { path: '../../public/fonts/Montserrat-Regular.woff2', weight: '400', style: 'normal' },
    { path: '../../public/fonts/Montserrat-SemiBold.woff2', weight: '600', style: 'normal' },
    { path: '../../public/fonts/Montserrat-Bold.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-display',
  display: 'swap',
});
