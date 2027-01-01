'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { publicExamApi } from '@/lib/api';

const staticLinks = {
  product: [
    { label: 'Downloads', href: '/download' },
    { label: 'Activate app', href: '/dashboard/activate' },
    { label: 'How to buy', href: '/pricing' },
  ],
  resources: [
    { label: 'Help & support', href: '/support' },
    { label: 'FAQs', href: '/faq' },
    { label: 'Contact us', href: '/contact' },
  ],
  account: [
    { label: 'Log in', href: '/login' },
    { label: 'Create account', href: '/register' },
    { label: 'Privacy policy', href: '/privacy' },
    { label: 'Terms of service', href: '/terms' },
  ],
};

const socialLinks = [
  {
    label: 'Facebook',
    href: 'https://www.facebook.com/Examinery.CBT.software',
    icon: (
      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
        <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
      </svg>
    ),
  },
  {
    label: 'TikTok',
    href: 'https://www.tiktok.com/@Examinery',
    icon: (
      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
        <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" />
      </svg>
    ),
  },
  {
    label: 'LinkedIn',
    href: 'https://linkedin.com/company/Examinery',
    icon: (
      <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
  },
];

export default function Footer() {
  const [prepareLinks, setPrepareLinks] = useState<{ label: string; href: string }[]>([]);

  useEffect(() => {
    publicExamApi.listExams()
      .then(res => {
        const links = (res.exams || []).map(exam => ({
          label: exam.name,
          href: `/exams/${exam.slug || exam.id}`,
        }));
        setPrepareLinks(links);
      })
      .catch(() => {
        setPrepareLinks([
          { label: 'JAMB / UTME', href: '/exams/jamb' },
          { label: 'WAEC / SSCE', href: '/exams/waec' },
          { label: 'BECE', href: '/exams/bece' },
          { label: 'NCEE', href: '/exams/ncee' },
        ]);
      });
  }, []);

  return (
    <footer className="bg-neutral-900 text-white">
      <div className="section-container py-12 md:py-16">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-8">
          {/* Brand */}
          <div className="col-span-2">
            <Link href="/" className="flex items-center gap-2 mb-4">
              <div className="w-10 h-10 bg-primary-500 rounded-xl flex items-center justify-center">
                <span className="text-xl font-bold text-neutral-900">E</span>
              </div>
              <span className="text-xl font-bold font-display">Examinery</span>
            </Link>
            <p className="text-neutral-400 mb-6 max-w-xs">
              Trusted CBT practice and Nigerian exam preparation software with quality past questions,
              detailed explanations and offline access.
            </p>
            {/* Exam body logos */}
            <div className="flex flex-wrap gap-2 mb-6">
              {[
                { src: '/images/jamb.webp', alt: 'JAMB' },
                { src: '/images/waec.png', alt: 'WAEC' },
                { src: '/images/neco.webp', alt: 'NECO' },
                { src: '/images/post-utme.webp', alt: 'Post-UTME' },
                { src: '/images/ncee.webp', alt: 'NCEE' },
              ].map((logo) => (
                <span
                  key={logo.alt}
                  className="inline-flex items-center gap-1.5 bg-neutral-800 rounded-full pl-1.5 pr-3 py-1"
                  title={logo.alt}
                >
                  <img src={logo.src} alt={logo.alt} className="w-5 h-5 object-contain" />
                  <span className="text-[10px] font-bold text-neutral-300">{logo.alt}</span>
                </span>
              ))}
            </div>
            {/* Social Links */}
            <div className="flex gap-3">
              {socialLinks.map((social) => (
                <a
                  key={social.label}
                  href={social.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-10 h-10 rounded-xl bg-neutral-800 hover:bg-primary-500 flex items-center justify-center text-neutral-400 hover:text-neutral-900 transition-colors"
                  aria-label={social.label}
                >
                  {social.icon}
                </a>
              ))}
            </div>
          </div>

          {/* Prepare */}
          <div>
            <h4 className="font-semibold mb-4">Prepare</h4>
            <ul className="space-y-2">
              {prepareLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-neutral-400 hover:text-primary-500 transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Product */}
          <div>
            <h4 className="font-semibold mb-4">Product</h4>
            <ul className="space-y-2">
              {staticLinks.product.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-neutral-400 hover:text-primary-500 transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Resources */}
          <div>
            <h4 className="font-semibold mb-4">Resources</h4>
            <ul className="space-y-2">
              {staticLinks.resources.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-neutral-400 hover:text-primary-500 transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Account */}
          <div>
            <h4 className="font-semibold mb-4">Account</h4>
            <ul className="space-y-2">
              {staticLinks.account.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-neutral-400 hover:text-primary-500 transition-colors"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 pt-8 border-t border-neutral-800 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-neutral-500 text-sm">
            &copy; {new Date().getFullYear()} Examinery. All rights reserved.
          </p>
          <div className="flex items-center gap-4 text-sm text-neutral-500">
            <a href="mailto:support@Examinery.com" className="hover:text-primary-500 transition-colors">
              support@Examinery.com
            </a>
            <span>·</span>
            <a href="tel:08133744803" className="hover:text-primary-500 transition-colors">
              08133744803
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
