import { redirect } from 'next/navigation';

// Today is the home of the app. Older links still come here.
export default function Page() {
  redirect('/dashboard/today');
}
