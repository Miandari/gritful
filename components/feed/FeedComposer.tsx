'use client';

import { useState } from 'react';
import { createSocialPost, type ActivityFeedItem } from '@/app/actions/activityFeed';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Send } from 'lucide-react';
import toast from 'react-hot-toast';

const MAX_LENGTH = 500;

interface FeedComposerProps {
  challengeId: string;
  currentUserId: string;
  currentUsername: string;
  currentAvatarUrl: string | null;
  onPosted: (activity: ActivityFeedItem) => void;
}

export function FeedComposer({
  challengeId,
  currentUserId,
  currentUsername,
  currentAvatarUrl,
  onPosted,
}: FeedComposerProps) {
  const [message, setMessage] = useState('');
  const [isPosting, setIsPosting] = useState(false);

  const trimmed = message.trim();

  const handlePost = async () => {
    if (!trimmed || isPosting) return;

    setIsPosting(true);
    try {
      const result = (await createSocialPost({ challengeId, message: trimmed })) as {
        success: boolean;
        activity?: any;
        error?: string;
      };

      if (!result.success || !result.activity) {
        throw new Error(result.error || 'Failed to post');
      }

      onPosted({
        ...result.activity,
        user: { username: currentUsername, avatar_url: currentAvatarUrl },
        user_reaction: null,
        reaction_breakdown: {},
      });
      setMessage('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to post');
    } finally {
      setIsPosting(false);
    }
  };

  return (
    <div className="flex items-end gap-3">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Write to the group</span>
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value.slice(0, MAX_LENGTH))}
          placeholder="Write to the group"
          rows={1}
          className="min-h-11 resize-none"
          disabled={isPosting}
        />
        {message.length > MAX_LENGTH - 100 && (
          <span className="mt-1 block text-sm text-muted-foreground">{MAX_LENGTH - message.length} left</span>
        )}
      </label>
      <Button onClick={handlePost} disabled={!trimmed || isPosting}>
        {isPosting ? 'Sending' : 'Send'}
      </Button>
    </div>
  );
}
