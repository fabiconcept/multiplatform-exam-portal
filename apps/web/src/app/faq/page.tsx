import type { Metadata } from 'next';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';
import FAQ from '@/components/landing/FAQ';

export const metadata: Metadata = {
  title: 'FAQ',
  description: 'Frequently asked questions about Examinery — pricing, offline use, devices, and more.',
};

export default function FaqPage() {
  return (
    <>
      <Navbar />
      <main className="pt-28 md:pt-36">
        <div className="section-container pb-4">
          <span className="badge-primary mb-4 inline-block">Help</span>
          <h1 className="text-4xl md:text-5xl font-display font-bold text-neutral-900 mb-4">
            Frequently asked questions
          </h1>
          <p className="text-lg text-neutral-600 max-w-2xl">
            Quick answers about Examinery. Can&apos;t find what you need?{' '}
            <a href="/support" className="text-primary-600 font-semibold hover:underline">
              Visit support
            </a>{' '}
            or{' '}
            <a href="/contact" className="text-primary-600 font-semibold hover:underline">
              contact us
            </a>
            .
          </p>
        </div>
        <FAQ />
      </main>
      <Footer />
    </>
  );
}
