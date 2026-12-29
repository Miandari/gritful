'use client';

import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AchievementBadge } from './AchievementBadge';
import type { AchievementCategory } from '@/lib/achievements/types';

interface AchievementPopupProps {
  achievement: {
    name: string;
    description: string;
    icon: string;
    category: AchievementCategory;
  } | null;
  open: boolean;
  onClose: () => void;
}

export function AchievementPopup({ achievement, open, onClose }: AchievementPopupProps) {
  if (!achievement) return null;

  return (
    <Dialog open={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="justify-items-center p-8 text-center sm:max-w-sm">
        <AchievementBadge {...achievement} earned size="lg" showName={false} />
        <DialogTitle className="text-2xl">{achievement.name}</DialogTitle>
        <DialogDescription className="text-base">{achievement.description}</DialogDescription>
        <Button onClick={onClose} className="mt-2 px-8">
          Nice
        </Button>
      </DialogContent>
    </Dialog>
  );
}

// Queue component to show multiple achievements in sequence
interface AchievementQueueProps {
  achievements: Array<{
    name: string;
    description: string;
    icon: string;
    category: AchievementCategory;
  }>;
  onComplete: () => void;
}

export function AchievementQueue({ achievements, onComplete }: AchievementQueueProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isOpen, setIsOpen] = useState(achievements.length > 0);

  const handleClose = () => {
    if (currentIndex < achievements.length - 1) {
      // Show next achievement
      setCurrentIndex(prev => prev + 1);
    } else {
      // All done
      setIsOpen(false);
      onComplete();
    }
  };

  useEffect(() => {
    if (achievements.length > 0) {
      setIsOpen(true);
      setCurrentIndex(0);
    }
  }, [achievements]);

  if (achievements.length === 0) return null;

  return (
    <AchievementPopup
      achievement={achievements[currentIndex]}
      open={isOpen}
      onClose={handleClose}
    />
  );
}
