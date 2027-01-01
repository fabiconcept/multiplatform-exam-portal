'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';

const stats = [
  { value: 'Thousands', label: 'of students prepared with Examinery' },
  { value: '10,000+', label: 'Past questions with explanations' },
  { value: '6', label: 'Major Nigerian exams covered' },
];

const examChips = [
  { label: 'JAMB', slug: 'jamb' },
  { label: 'WAEC', slug: 'waec' },
  { label: 'Post-UTME', slug: 'post-utme' },
  { label: 'BECE', slug: 'bece' },
  { label: 'NECO', slug: 'neco' },
  { label: 'NCEE', slug: 'ncee' },
];

const demoOptions = [
  { id: 'A', text: '5', correct: true },
  { id: 'B', text: '10', correct: false },
  { id: 'C', text: '7.5', correct: false },
  { id: 'D', text: '8', correct: false },
];

export default function Hero() {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <section className="relative pt-32 pb-20 md:pt-40 md:pb-28 overflow-hidden">
      {/* Background photo + left-to-right dark gradient for headline contrast */}
      <div className="absolute inset-0">
        <Image
          src="/images/photos/studying.jpg"
          alt=""
          fill
          sizes="100vw"
          priority
          className="object-cover object-[center_20%] md:object-center"
          aria-hidden="true"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-neutral-900/92 via-neutral-900/78 to-neutral-900/45 md:from-neutral-900/90 md:via-neutral-900/70 md:to-neutral-900/30" />
        <div className="absolute inset-0 bg-gradient-to-t from-neutral-900/50 via-transparent to-transparent md:hidden" />
      </div>

      <div className="section-container relative">
        <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
          {/* Left Content */}
          <div className="text-center lg:text-left">
            <div className="inline-flex items-center gap-2 bg-white/90 backdrop-blur-sm text-neutral-900 text-sm font-semibold px-4 py-2 rounded-full mb-6 shadow-sm">
              <span className="w-2 h-2 bg-success-500 rounded-full animate-pulse" />
              Free practice, no credit card needed
            </div>

            <h1 className="text-4xl md:text-5xl lg:text-6xl font-display font-bold text-white leading-[1.08] mb-6">
              Thousands of students used Examinery
              <span className="block text-primary-300 mt-1">to pass their exams. You can too.</span>
            </h1>

            <p className="text-lg md:text-xl text-neutral-200 mb-10 max-w-xl mx-auto lg:mx-0 leading-relaxed">
              Practice JAMB, WAEC, Post-UTME, BECE, NECO &amp; NCEE with real past questions,
              instant grading, and detailed explanations, online or offline.
            </p>

            {/* Exam body logos */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 mb-10">
              {[
                { src: '/images/jamb.webp', alt: 'JAMB' },
                { src: '/images/waec.png', alt: 'WAEC' },
                { src: '/images/neco.webp', alt: 'NECO' },
                { src: '/images/post-utme.webp', alt: 'Post-UTME' },
                { src: '/images/ncee.webp', alt: 'NCEE' },
              ].map((logo) => (
                <span
                  key={logo.alt}
                  className="inline-flex items-center gap-2 bg-white/90 backdrop-blur-sm rounded-full pl-2 pr-4 py-1.5 shadow-sm"
                >
                  <img src={logo.src} alt={logo.alt} className="w-7 h-7 object-contain" />
                  <span className="text-xs font-bold text-neutral-800">{logo.alt}</span>
                </span>
              ))}
            </div>

            {/* Exam chips → register with exam preselected */}
            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 mb-8">
              {examChips.map((chip) => (
                <Link
                  key={chip.slug}
                  href={`/register?exam=${chip.slug}`}
                  className="text-xs font-semibold bg-white/15 backdrop-blur text-white border border-white/20 px-3 py-1.5 rounded-full hover:bg-white/25 transition-colors"
                >
                  {chip.label}
                </Link>
              ))}
            </div>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-4 justify-center lg:justify-start mb-10">
              <Link
                href="/register"
                className="px-8 py-4 bg-white text-neutral-900 font-semibold rounded-full text-lg hover:bg-gray-100 hover:shadow-xl active:scale-[0.98] transition-all duration-200 inline-flex items-center justify-center gap-2"
              >
                Start practising free
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
              <Link
                href="/exams"
                className="px-8 py-4 bg-white/15 backdrop-blur text-white font-semibold rounded-full text-lg hover:bg-white/25 hover:shadow-lg active:scale-[0.98] transition-all duration-200 inline-flex items-center justify-center"
              >
                Browse exams
              </Link>
            </div>

            {/* Trust indicators */}
            <div className="flex flex-wrap gap-6 justify-center lg:justify-start">
              {stats.map((stat) => (
                <div key={stat.label} className="text-center lg:text-left">
                  <p className="text-2xl font-bold text-white">{stat.value}</p>
                  <p className="text-sm text-neutral-300 font-medium">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Right Content - App Preview */}
          <div className="relative flex justify-center lg:justify-end">
            {/* Decorative ring */}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-72 h-72 md:w-96 md:h-96 rounded-full border-2 border-dashed border-white/30 dark:border-gray-600/30 animate-[spin_60s_linear_infinite]" />
            </div>

            {/* Main card */}
            <div className="relative bg-white rounded-3xl p-6 md:p-8 shadow-2xl shadow-neutral-900/15 w-full max-w-md">
              {/* Header */}
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-primary-100 rounded-xl flex items-center justify-center">
                    <svg className="w-5 h-5 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                    </svg>
                  </div>
                  <div>
                    <p className="font-semibold text-neutral-900 text-sm">JAMB/UTME Practice</p>
                    <p className="text-xs text-neutral-500">Mathematics</p>
                  </div>
                </div>
                <span className="text-xs font-medium text-success-600 bg-success-50 px-3 py-1 rounded-full">
                  83% score
                </span>
              </div>

              {/* Question */}
              <p className="text-neutral-700 mb-4 text-sm leading-relaxed">
                Solve for x: if 2x + 5 = 15, what is the value of x?
              </p>

              {/* Options — tap to reveal explanation */}
              <div className="space-y-2 mb-4">
                {demoOptions.map((option) => {
                  const isChosen = selected === option.id;
                  const showCorrect = selected && option.correct;
                  const showWrong = isChosen && !option.correct;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => setSelected(option.id)}
                      className={`w-full text-left p-3 rounded-xl border-2 text-sm font-medium transition-colors ${
                        showCorrect
                          ? 'border-success-500 bg-success-50 text-success-700'
                          : showWrong
                            ? 'border-error-500 bg-error-50 text-error-700'
                            : selected
                              ? 'border-neutral-200 text-neutral-400'
                              : 'border-neutral-200 text-neutral-600 hover:border-primary-300 hover:bg-primary-50/40'
                      }`}
                    >
                      {option.id}. {option.text}
                    </button>
                  );
                })}
              </div>

              {/* Explanation — only after a choice */}
              {selected && (
                <div className="p-3 bg-primary-50 rounded-xl border border-primary-200">
                  <p className="text-xs font-medium text-primary-700">Explanation</p>
                  <p className="text-xs text-primary-600 mt-1">
                    Subtract 5 from both sides: 2x = 10, then divide by 2: x = 5
                  </p>
                </div>
              )}

              {/* Progress bar */}
              <div className="mt-6 flex items-center gap-3">
                <div className="flex-1 h-2 bg-neutral-100 rounded-full overflow-hidden">
                  <div className="h-full bg-primary-500 rounded-full" style={{ width: '65%' }} />
                </div>
                <span className="text-xs font-medium text-neutral-500">13/20</span>
              </div>
            </div>

            {/* Floating badge */}
            <div className="absolute -bottom-4 left-4 md:left-0 bg-neutral-900 dark:bg-[#16162a] text-white px-5 py-3 rounded-2xl flex items-center gap-3 shadow-xl">
              <div className="w-10 h-10 bg-success-500 rounded-full flex items-center justify-center">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold">Works offline</p>
                <p className="text-xs text-neutral-400 dark:text-gray-500">No data required</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
