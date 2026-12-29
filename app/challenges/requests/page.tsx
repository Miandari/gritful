import { redirect } from 'next/navigation';

// Join requests are answered in the Inbox. Older links still come here.
export default function Page() {
  redirect('/notifications');
}
