import { SimpleHeader } from '@/components/layout/SimpleHeader';

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <SimpleHeader />
      <main>{children}</main>
    </>
  );
}
