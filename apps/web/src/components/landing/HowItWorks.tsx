import Link from 'next/link';
import Image from 'next/image';

const steps = [
  {
    number: '01',
    title: 'Pick your exam',
    description: 'JAMB, WAEC, Post-UTME, BECE, NECO, or NCEE, choose the exam you are preparing for. We cover all major Nigerian exams.',
    icon: (
      <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
      </svg>
    ),
  },
  {
    number: '02',
    title: 'Choose your subjects',
    description: 'Select the subjects you want to practice. Focus on your weak areas or cover everything, it is your choice.',
    icon: (
      <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
      </svg>
    ),
  },
  {
    number: '03',
    title: 'Practice and learn',
    description: 'Answer real past questions, read detailed explanations after each one, and watch your score improve over time.',
    icon: (
      <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
      </svg>
    ),
  },
  {
    number: '04',
    title: 'Walk into your exam confident',
    description: 'You have practiced the real questions under real conditions. Nothing on exam day will surprise you.',
    icon: (
      <svg className="w-7 h-7" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
      </svg>
    ),
  },
];

export default function HowItWorks() {
  return (
    <section className="relative py-16 md:py-24 bg-background-100 overflow-hidden">
      <div className="section-container relative">
        {/* Section Header */}
        <div className="text-center mb-12 md:mb-16">
          <span className="badge-accent mb-4 inline-block">How It Works</span>
          <h2 className="text-3xl md:text-4xl lg:text-5xl font-display font-bold text-neutral-900 mb-4">
            From download to exam day, in four steps
          </h2>
          <p className="text-lg text-neutral-600 max-w-2xl mx-auto">
            No complicated setup. No wasted time. Just pick your exam and start practicing.
          </p>
        </div>

        {/* Mobile: photo above steps (4:3); Desktop: photo 40% | steps 60% */}
        <div className="grid lg:grid-cols-[2fr_3fr] gap-8 lg:gap-12 items-start">
          <div className="lg:order-1 order-1">
            <div className="relative aspect-[4/3] lg:aspect-auto lg:h-full lg:min-h-[420px] rounded-3xl overflow-hidden shadow-lg">
              <Image
                src="/images/photos/how-it-works.jpg"
                alt="Young man reading with books and a tablet"
                fill
                sizes="(max-width: 1024px) 100vw, 40vw"
                className="object-cover object-[center_18%]"
              />
            </div>
          </div>

          <div className="lg:order-2 order-2 grid sm:grid-cols-2 gap-6 lg:gap-8">
            {steps.map((step) => (
              <div key={step.number} className="relative">
                <div className="card-hover text-center relative bg-white h-full">
                  {/* Step Number */}
                  <div className="w-20 h-20 mx-auto mb-5 bg-primary-50 rounded-2xl flex items-center justify-center relative">
                    {step.icon}
                    <span className="absolute -top-2 -right-2 w-7 h-7 bg-primary-500 rounded-full flex items-center justify-center text-xs font-bold text-[#2A241E] shadow-md">
                      {step.number}
                    </span>
                  </div>

                  {/* Content */}
                  <h3 className="text-lg font-semibold text-neutral-900 mb-2">
                    {step.title}
                  </h3>
                  <p className="text-sm text-neutral-600 leading-relaxed px-2 pb-2">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CTA */}
        <div className="text-center mt-12">
          <Link href="/register" className="btn-primary text-lg px-8 py-4">
            Get started, it&apos;s free
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
            </svg>
          </Link>
        </div>
      </div>
    </section>
  );
}
