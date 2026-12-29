import { redirect } from 'next/navigation';
import { CreateForm } from '@/components/challenges/create/CreateForm';
import { createClient } from '@/lib/supabase/server';

export default async function CreatePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=/challenges/create');

  return (
    <div className="mx-auto max-w-xl px-5 pt-7 pb-16 sm:pt-10">
      <CreateForm />
    </div>
  );
}
