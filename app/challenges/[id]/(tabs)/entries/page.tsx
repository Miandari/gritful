import { redirect } from 'next/navigation';

// Links in older emails and notifications still come here.
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const { id } = await params;
  const { date } = await searchParams;
  redirect(`/challenges/${id}/days${date ? `?date=${encodeURIComponent(date)}` : ''}`);
}
