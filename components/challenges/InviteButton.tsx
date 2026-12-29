'use client';

import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { getShareUrl } from '@/app/actions/challengeShare';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { buildPublicShareUrl } from '@/lib/utils/shareUrls';

interface InviteButtonProps {
  challengeId: string;
  challengeName: string;
  isPublic: boolean;
  /** Filled while inviting is the next thing to do. */
  isMain?: boolean;
}

/** Opens the phone's own share sheet with the link. Computers get the link to copy. */
export function InviteButton({ challengeId, challengeName, isPublic, isMain }: InviteButtonProps) {
  const [link, setLink] = useState<string | null>(null);
  const [isGetting, setIsGetting] = useState(false);
  const request = useRef<Promise<string | null> | null>(null);

  // A private link comes from the server. Asking for it as the finger goes down
  // has it ready in time: Safari only opens the share sheet right after a tap.
  const getLink = () =>
    (request.current ??= isPublic
      ? Promise.resolve(buildPublicShareUrl(challengeId, window.location.origin))
      : getShareUrl(challengeId)
          .then((result) => {
            if (result.url) return result.url;
            toast.error(
              result.error === 'no_invite_link'
                ? 'Only the person who started this can invite people.'
                : 'The link could not be made. Try again.'
            );
            request.current = null;
            return null;
          })
          .catch(() => {
            toast.error('The link could not be made. Check your connection.');
            request.current = null;
            return null;
          }));

  const invite = async () => {
    setIsGetting(true);
    const url = await getLink();
    setIsGetting(false);
    if (!url) return;
    if (typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches) {
      try {
        // Only the link: with a text beside it, "Copy" in the share sheet copies both.
        return await navigator.share({ title: challengeName, url });
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
    }
    setLink(url);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link!);
      toast.success('Copied');
      setLink(null);
    } catch {
      toast('Press and hold the link to copy it.');
    }
  };

  return (
    <>
      <Button
        variant={isMain ? 'default' : 'outline'}
        size={isMain ? 'default' : 'sm'}
        onPointerDown={() => getLink()}
        onClick={invite}
        disabled={isGetting}
      >
        Invite
      </Button>
      <Dialog open={link !== null} onOpenChange={(open) => !open && setLink(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-2xl">Invite people</DialogTitle>
            <DialogDescription>
              {isPublic ? 'Anyone with this link can join.' : 'Whoever has this link can join, so only send it to people you want in.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-3">
            <Input readOnly value={link || ''} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
            <Button onClick={copy}>Copy</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
