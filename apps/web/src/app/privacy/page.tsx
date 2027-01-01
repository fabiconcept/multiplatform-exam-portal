import type { Metadata } from 'next';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Examinery collects, uses, and protects your personal information.',
};

const sections = [
  {
    title: '1. Who We Are',
    body: [
      'Examinery is a CBT practice platform for Nigerian examinations. This Privacy Policy explains what information we collect when you use our website and apps (Android, iOS, Windows, macOS), how we use it, and the choices you have. For privacy questions, contact support@Examinery.com.',
    ],
  },
  {
    title: '2. Information We Collect',
    body: [
      'Information you provide:',
      '• Account details — name, email address, password (stored only as a salted hash), target examination, and optional profile fields such as phone, school, and target score;\n• Payment information — transaction references and payment status from our payment provider (Paystack). We do not collect or store your full card number or CVV;\n• Support communications — messages you send us via the contact form, email, or WhatsApp.',
      'Information collected automatically:',
      '• Usage data — questions answered, practice sessions, scores, streaks, time spent, bookmarks, and device type;\n• Technical data — IP address, app version, operating system, and diagnostic logs when you use the Service.',
    ],
  },
  {
    title: '3. How We Use Your Information',
    body: [
      'We use collected information to:',
      '• Create and manage your account, and verify your email address;\n• Process activation payments and deliver activation keys;\n• Provide, personalise, and improve the Service, including progress tracking, analytics, and offline content downloads;\n• Send transactional messages (verification emails, password resets, activation keys, security alerts);\n• Detect, prevent, and respond to fraud, abuse, and security incidents;\n• Comply with legal obligations.',
      'We do not sell your personal information to third parties.',
    ],
  },
  {
    title: '4. Payment Processing',
    body: [
      'Payments are handled by Paystack, a PCI-DSS compliant payment processor. Paystack processes your payment details according to its own privacy policy. We receive only the transaction reference, amount, and status needed to activate your account.',
    ],
  },
  {
    title: '5. Email Communications',
    body: [
      'We send essential emails — account verification, password resets, and activation keys — using Resend as our email delivery provider. You cannot opt out of these transactional emails while your account is active. Marketing emails, if any, will include an unsubscribe link.',
    ],
  },
  {
    title: '6. Sharing of Information',
    body: [
      'We share information only with:',
      '• Service providers who help us operate — hosting (Vercel), database (Turso), email (Resend), and payments (Paystack) — each bound to process data only on our instructions;\n• Law enforcement or regulators when required by law, court order, or to protect the rights, property, and safety of Examinery, our users, or the public;\n• A successor entity in the event of a merger, acquisition, or sale of assets, with notice to you.',
    ],
  },
  {
    title: '7. Data Retention',
    body: [
      'We keep account data for as long as your account is active and as needed to provide the Service. Payment records are retained for accounting and legal compliance. When you delete your account, we remove or anonymise personal data within a reasonable period, except where retention is required by law.',
    ],
  },
  {
    title: '8. Data Security',
    body: [
      'We protect your information with industry-standard measures — encrypted HTTPS connections, hashed passwords, restricted database access, and role-based admin controls. No method of transmission or storage is 100% secure; we cannot guarantee absolute security, but we work hard to protect your data.',
    ],
  },
  {
    title: '9. Children\'s Privacy',
    body: [
      'The Service is intended for students preparing for examinations and is suitable for minors with parental consent. We do not knowingly collect personal information from children under 13 without parental consent. If you believe a child has provided us data without consent, contact us and we will delete it.',
    ],
  },
  {
    title: '10. Your Rights',
    body: [
      'You may:',
      '• Access, correct, or update your profile information from your dashboard settings;\n• Request a copy of the data we hold about you;\n• Request deletion of your account and associated personal data;\n• Opt out of non-essential communications.\n\nTo exercise any of these rights, email support@Examinery.com. We will respond within a reasonable time.',
    ],
  },
  {
    title: '11. Cookies',
    body: [
      'Our website uses a small number of essential cookies to keep you signed in and remember your preferences. We do not use third-party advertising cookies. You can control cookies through your browser settings; disabling essential cookies may prevent sign-in from working.',
    ],
  },
  {
    title: '12. Changes to This Policy',
    body: [
      'We may update this Privacy Policy from time to time. Material changes will be announced through the Service or by email. The "Last updated" date at the top of this page reflects the latest revision.',
    ],
  },
  {
    title: '13. Contact Us',
    body: [
      'For questions about this Privacy Policy or your data: Email: support@Examinery.com · Phone: 08133744803.',
    ],
  },
];

export default function PrivacyPage() {
  return (
    <>
      <Navbar />
      <main className="pt-28 pb-16 md:pt-36 md:pb-24">
        <div className="bg-neutral-900 py-16 md:py-24 mb-12">
          <div className="section-container text-center">
            <span className="badge bg-white/10 text-white mb-4 inline-block">Legal</span>
            <h1 className="text-4xl md:text-5xl font-display font-bold text-white mb-4">
              Privacy Policy
            </h1>
            <p className="text-neutral-400 max-w-2xl mx-auto">
              Last updated: January 2027. Your trust matters — here is exactly how we handle your data.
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
