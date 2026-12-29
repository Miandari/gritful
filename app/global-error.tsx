'use client';

// Shown when even the layout failed, so it brings its own colors and fonts.
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          colorScheme: 'light dark',
          margin: 0,
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
          background: 'light-dark(#f6f6f7, #0d0d10)',
          color: 'light-dark(#1e1c1f, #f7f6f9)',
          font: '1rem/1.6 system-ui, sans-serif',
        }}
      >
        <div style={{ maxWidth: 380, padding: '2rem' }}>
          <h1 style={{ font: '600 1.9rem/1.2 Georgia, serif', margin: 0 }}>Something went wrong</h1>
          <p style={{ color: 'light-dark(#54515a, #c6c4ce)', margin: '0.75rem 0 1.5rem' }}>
            Gritful did not load. What you saved before is safe.
          </p>
          <button
            onClick={reset}
            style={{
              background: 'light-dark(#1e1c1f, #f7f6f9)',
              color: 'light-dark(#f6f6f7, #0d0d10)',
              border: 0,
              borderRadius: 999,
              padding: '0.7rem 1.4rem',
              font: 'inherit',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
