import type { Metadata } from 'next';
import Link from 'next/link';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';

export const metadata: Metadata = {
  title: 'Help & Support',
  description: 'Get help with Examinery — activation, payments, downloads, account issues, and contact options.',
};

const topics = [
  {
    title: 'Getting started',
    description: 'Create an account, pick your exam, and start your first practice session.',
    href: '/faq',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
  {
    title: 'Activation & payments',
    description: 'How to activate your account, pay online, and find your activation key.',
    href: '/pricing',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
      </svg>
    ),
  },
  {
    title: 'Download the app',
    description: 'Install Examinery on Android, iPhone, Windows, or macOS.',
    href: '/download',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
      </svg>
    ),
  },
  {
    title: 'Account & email issues',
    description: 'Verification emails, password resets, and login problems.',
    href: '/contact',
    icon: (
      <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
      </svg>
    ),
  },
];

const quickAnswers = [
  {
    q: 'I didn\'t receive my verification email',
    a: 'Check your spam/promotions folder first. You can resend it from the check-email screen after registering. Still nothing? Contact support and we will re-send it for you.',
  },
  {
    q: 'My activation key isn\'t working',
    a: 'Keys are single-use and case-sensitive. Make sure you are signed in with the same account you paid with. If the key was already used or you paid but got no key, contact support with your payment reference.',
  },
  {
    q: 'I paid but my account isn\'t activated',
    a: 'Payments usually confirm within seconds. Go to Dashboard → Activate and try verifying again with the same reference. If it still fails, send us the payment reference (starts with ES-) via the contact page.',
  },
  {
    q: 'The app opens to a blank screen',
    a: 'Update to the latest version from the Play Store or App Store. If it persists, reinstall the app and make sure you have an internet connection for the first launch.',
  },
];

export default function SupportPage() {
  return (
    <>
      <Navbar />
      <main className="pt-28 pb-16 md:pt-36 md:pb-24">
        {/* Header */}
        <div className="bg-neutral-900 py-16 md:py-24 mb-16">
          <div className="section-container text-center">
            <span className="badge bg-white/10 text-white mb-4 inline-block">Support</span>
            <h1 className="text-4xl md:text-5xl lg:text-6xl font-display font-bold text-white mb-6">
              How can we help?
            </h1>
            <p className="text-lg md:text-xl text-neutral-400 max-w-2xl mx-auto">
              Find quick answers below, browse the FAQ, or reach a human — we typically reply within one business day.
            </p>
          </div>
        </div>

        <div className="section-container">
          {/* Topic cards */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-16">
            {topics.map((topic) => (
              <Link
                key={topic.title}
                href={topic.href}
                className="bg-white rounded-2xl p-6 border border-neutral-200 hover:border-primary-300 hover:shadow-md transition-all group"
              >
                <div className="w-12 h-12 rounded-xl bg-primary-100 text-primary-600 flex items-center justify-center mb-4 group-hover:bg-primary-500 group-hover:text-white transition-colors">
                  {topic.icon}
                </div>
                <h3 className="font-bold text-neutral-900 mb-2">{topic.title}</h3>
                <p className="text-sm text-neutral-500 leading-relaxed">{topic.description}</p>
              </Link>
            ))}
          </div>

          {/* Quick answers */}
          <div className="max-w-3xl mb-16">
            <h2 className="text-2xl md:text-3xl font-display font-bold mb-6">
              Quick fixes for common issues
            </h2>
            <div className="space-y-4">
              {quickAnswers.map((item) => (
                <div key={item.q} className="bg-white rounded-2xl border border-neutral-200 p-6">
                  <h3 className="font-semibold text-neutral-900 mb-2">{item.q}</h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">{item.a}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Contact options */}
          <div className="bg-primary-50 rounded-3xl p-8 md:p-12 border border-primary-100">
            <div className="grid md:grid-cols-3 gap-8 text-center md:text-left">
              <div>
                <h3 className="font-bold text-neutral-900 mb-2">Email support</h3>
                <a
                  href="mailto:support@Examinery.com"
                  className="text-primary-600 font-semibold hover:underline"
                >
                  support@Examinery.com
                </a>
                <p className="text-sm text-neutral-500 mt-1">Replies within 1 business day</p>
              </div>
              <div>
                <h3 className="font-bold text-neutral-900 mb-2">Phone / WhatsApp</h3>
                <a href="tel:08133744803" className="text-primary-600 font-semibold hover:underline">
                  08133744803
                </a>
                <p className="text-sm text-neutral-500 mt-1">Mon–Fri, 9am–5pm WAT</p>
              </div>
              <div>
                <h3 className="font-bold text-neutral-900 mb-2">Still stuck?</h3>
                <Link
                  href="/contact"
                  className="inline-block px-6 py-3 bg-neutral-900 text-white font-semibold rounded-full hover:bg-neutral-800 transition-colors text-sm"
                >
                  Contact form
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
