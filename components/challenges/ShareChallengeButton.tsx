'use client';

import { useState } from 'react';
import { Share2, Check } from 'lucide-react';
import { buildPublicShareUrl } from '@/lib/utils/shareUrls';
import toast from 'react-hot-toast';

export function ShareIconButton({
  challengeId,
  challengeName,
}: {
  challengeId: string;
  challengeName: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://www.gritful.app';
    const url = buildPublicShareUrl(challengeId, baseUrl);

    if (navigator.share) {
      try {
        await navigator.share({ title: challengeName, url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        // Fall through to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Could not copy link');
    }
  };

  return (
    <button
      onClick={handleShare}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
      aria-label={`Share ${challengeName}`}
      title="Share"
    >
      {copied ? (
        <Check className="h-4 w-4 text-primary" />
      ) : (
        <Share2 className="h-4 w-4" />
      )}
    </button>
  );
}
