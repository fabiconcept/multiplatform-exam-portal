import { redirect, notFound } from 'next/navigation';
import type { Metadata } from 'next';

/**
 * API exam slugs (slugified names) and id fallbacks that don't match the
 * static marketing pages under /exams/. Static routes win over this dynamic
 * segment, so only non-matching slugs land here.
 */
const SLUG_ALIASES: Record<string, string> = {
  // Live API slugs → static pages
  'jamb-utme': '/exams/jamb',
  'waec-ssce': '/exams/waec',
  'post-utme': '/exams/postutme',
  ncee: '/exams/ncee',
  // Common variants / names without a dedicated page
  jamb: '/exams/jamb',
  utme: '/exams/jamb',
  waec: '/exams/waec',
  ssce: '/exams/waec',
  postutme: '/exams/postutme',
  'post-jamb': '/exams/postutme',
  bece: '/exams/bece',
  neco: '/exams',
};

type Props = { params: { slug: string } };

export function generateMetadata({ params }: Props): Metadata {
  const slug = decodeURIComponent(params.slug).toLowerCase();
  const target = SLUG_ALIASES[slug];
  const title = target ? 'Exam' : 'Page Not Found';
  return { title };
}

export default function ExamSlugPage({ params }: Props) {
  const slug = decodeURIComponent(params.slug).toLowerCase().trim();

  if (!slug) notFound();

  const alias = SLUG_ALIASES[slug];
  if (alias) redirect(alias);

  // Fallbacks used when a card links by exam.id (e.g. exam-001) or a UUID
  if (/^exam-/i.test(slug) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug)) {
    redirect('/exams');
  }

  notFound();
}
