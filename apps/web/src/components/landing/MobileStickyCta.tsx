'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export default function MobileStickyCta() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 420);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!show) return null;

  return (
    <div className="fixed bottom-0 inset-x-0 z-40 lg:hidden px-4 pb-4 pt-3 bg-gradient-to-t from-neutral-900/95 via-neutral-900/80 to-transparent pointer-events-none">
      <Link
        href="/register"
        className="pointer-events-auto block w-full py-4 bg-primary-500 text-neutral-900 font-semibold rounded-full text-center shadow-lg shadow-primary-500/30 active:scale-[0.98] transition-transform"
      >
        Start practising free
      </Link>
    </div>
  );
}
