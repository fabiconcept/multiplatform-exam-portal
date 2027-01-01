import type { Metadata } from 'next';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'Terms and conditions for using the Examinery CBT practice platform and apps.',
};

const sections = [
  {
    title: '1. Acceptance of Terms',
    body: [
      'By creating an account, downloading our apps, or using Examinery (the "Service"), you agree to be bound by these Terms of Service. If you do not agree to all of these terms, do not use the Service.',
      'These terms apply to all visitors, users, and others who access or use the Service on any device — web, Android, iOS, Windows, or macOS.',
    ],
  },
  {
    title: '2. Description of Service',
    body: [
      'Examinery is an independent computer-based testing (CBT) practice platform for Nigerian examinations including JAMB/UTME, WAEC/SSCE, BECE, NECO, NCEE, and Post-UTME. We provide past questions, explanations, timed exam simulations, progress tracking, and related study tools.',
      'Examinery is not affiliated with, endorsed by, or operated by JAMB, WAEC, NECO, NABTEB, any university, or any government agency. Examination names and related materials belong to their respective owners.',
    ],
  },
  {
    title: '3. Accounts & Registration',
    body: [
      'You must provide accurate, complete information when registering and keep it up to date. You are responsible for safeguarding your password and for all activity that occurs under your account.',
      'You must be at least 13 years old (or the age of digital consent in your jurisdiction) to use the Service. If you are under 18, you confirm that you have permission from a parent or guardian to use the Service.',
      'One account is intended for one individual. Sharing accounts, reselling access, or allowing others to use your activation key may result in suspension.',
    ],
  },
  {
    title: '4. Activation Fees & Payments',
    body: [
      'Basic practice content is free. Full access to all subjects and features requires a one-time activation fee, currently ₦3,000, payable through our payment provider (Paystack). Prices may change for future purchases; fees already paid are non-refundable except where required by law or where we decide otherwise at our discretion.',
      'Payment is processed securely by Paystack. We never see or store your full card details. Your account is activated only after the payment provider confirms successful payment.',
      'Activation keys are single-use and linked to your account. Unauthorized reproduction or sale of activation keys is prohibited.',
    ],
  },
  {
    title: '5. Acceptable Use',
    body: [
      'You agree not to:',
      '• Reverse engineer, decompile, scrape, or attempt to extract the question bank or explanations from the apps or website;\n• Share, resell, or redistribute question content, screenshots, or activation keys;\n• Use automated tools (bots, scripts, crawlers) to access the Service;\n• Interfere with or disrupt the Service, servers, or networks;\n• Use the Service for any unlawful purpose or to violate any applicable law in Nigeria or elsewhere.',
    ],
  },
  {
    title: '6. Intellectual Property',
    body: [
      'The Service, including its software, design, logos, explanations, and original content, is owned by Examinery and protected by copyright and other intellectual property laws. Past examination questions remain the property of the respective examination bodies and are provided for practice and educational purposes.',
    ],
  },
  {
    title: '7. Offline Use & Devices',
    body: [
      'Our desktop and mobile apps allow you to download content for offline practice after activation. Downloaded content is licensed to you for personal, non-commercial use on your own devices only. You may install the app on a reasonable number of personal devices tied to your account.',
    ],
  },
  {
    title: '8. Disclaimer of Warranties',
    body: [
      'The Service is provided "as is" and "as available" without warranties of any kind, express or implied. We do not guarantee that the Service will be uninterrupted, error-free, or that it will improve your examination results. Practice scores and predictions are estimates only and do not guarantee admission or examination outcomes.',
    ],
  },
  {
    title: '9. Limitation of Liability',
    body: [
      'To the maximum extent permitted by law, Examinery shall not be liable for any indirect, incidental, special, consequential, or punitive damages, or any loss of data, profits, or goodwill, arising from your use of the Service. Our total liability for any claim shall not exceed the amount you paid us in the twelve months preceding the claim.',
    ],
  },
  {
    title: '10. Termination',
    body: [
      'We may suspend or terminate your access to the Service at any time, with or without notice, if you breach these terms, engage in fraudulent payment activity, or misuse the Service. You may stop using the Service at any time by deleting your account or the apps from your devices.',
    ],
  },
  {
    title: '11. Changes to These Terms',
    body: [
      'We may update these terms from time to time. Material changes will be communicated through the Service or by email. Continued use of the Service after changes take effect constitutes acceptance of the revised terms.',
    ],
  },
  {
    title: '12. Contact',
    body: [
      'Questions about these Terms of Service? Email us at support@Examinery.com or call 08133744803.',
    ],
  },
];

export default function TermsPage() {
  return (
    <>
      <Navbar />
      <main className="pt-28 pb-16 md:pt-36 md:pb-24">
        <div className="bg-neutral-900 py-16 md:py-24 mb-12">
          <div className="section-container text-center">
            <span className="badge bg-white/10 text-white mb-4 inline-block">Legal</span>
            <h1 className="text-4xl md:text-5xl font-display font-bold text-white mb-4">
              Terms of Service
            </h1>
            <p className="text-neutral-400 max-w-2xl mx-auto">
              Last updated: January 2027. Please read these terms carefully before using Examinery.
            </p>
          </div>
        </div>

        <div className="section-container max-w-3xl">
          <div className="bg-white rounded-3xl border border-neutral-200 p-8 md:p-10 space-y-8">
            {sections.map((section) => (
              <section key={section.title}>
                <h2 className="text-xl font-bold text-neutral-900 mb-3">{section.title}</h2>
                {section.body.map((para, i) => (
                  <p
                    key={i}
                    className="text-neutral-600 leading-relaxed mb-3 whitespace-pre-line"
                  >
                    {para}
                  </p>
                ))}
              </section>
            ))}
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
