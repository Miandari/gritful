import { redirect } from 'next/navigation';

// Links in older emails and notifications still come here.
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/challenges/${id}/days#badges`);
}
