'use client';

import { useState } from 'react';
import { createSocialPost, type ActivityFeedItem } from '@/app/actions/activityFeed';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2, Send } from 'lucide-react';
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
    <Card>
      <CardContent className="pt-4 pb-3">
        <Textarea
          value={message}
          onChange={(e) => setMessage(e.target.value.slice(0, MAX_LENGTH))}
          placeholder="Say something to the group..."
          rows={2}
          className="resize-none"
          disabled={isPosting}
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-muted-foreground">
            {message.length}/{MAX_LENGTH}
          </span>
          <Button size="sm" onClick={handlePost} disabled={!trimmed || isPosting}>
            {isPosting ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <Send className="h-4 w-4 mr-1" />
            )}
            Post
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
