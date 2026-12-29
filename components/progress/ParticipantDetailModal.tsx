'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { format } from 'date-fns';
import { Stats } from '@/components/shared/Stats';
import { DayCalendar } from './DayCalendar';
import { getDayStatus } from '@/lib/utils/calendarStatus';
import { DayDetailModal } from './DayDetailModal';
import EmailParticipantButton from '@/components/challenges/EmailParticipantButton';

interface DailyEntry {
  entry_date: string;
  is_completed: boolean;
  points_earned?: number;
  bonus_points?: number;
  submitted_at?: string;
  metric_data?: any;
  notes?: string;
}

interface Participant {
  id: string;
  user_id: string;
  current_streak: number;
  longest_streak: number;
  total_points: number;
  profile: {
    username: string;
    avatar_url: string | null;
  };
  completedDays: number;
  totalDays: number;
  lastActivity: string | null;
  entries: DailyEntry[];
}

interface ParticipantDetailModalProps {
  participant: Participant;
  currentUserId: string;
  challengeId: string;
  challengeName: string;
  challengeCreatorId: string;
  challengeStartDate: Date;
  challengeEndDate: Date;
  challengeMetrics: any[];
  isOpen: boolean;
  onClose: () => void;
}

export function ParticipantDetailModal({
  participant,
  currentUserId,
  challengeId,
  challengeName,
  challengeCreatorId,
  challengeStartDate,
  challengeEndDate,
  challengeMetrics,
  isOpen,
  onClose
}: ParticipantDetailModalProps) {
  const [selectedDay, setSelectedDay] = useState<{ date: Date; entry: DailyEntry | null } | null>(null);

  // Create a map of dates to entries for quick lookup
  const entryMap = new Map(
    participant.entries.map(entry => [entry.entry_date, entry])
  );

  const isCreator = currentUserId === challengeCreatorId;
  const isNotSelf = participant.user_id !== currentUserId;

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-start justify-between gap-4 pr-8">
              <div>
                <DialogTitle className="text-2xl">
                  {participant.profile.username || 'Unknown User'}
                </DialogTitle>
                <DialogDescription>
                  Their days so far
                </DialogDescription>
              </div>
              {isCreator && isNotSelf && (
                <EmailParticipantButton
                  challengeId={challengeId}
                  challengeName={challengeName}
                  participantUserId={participant.user_id}
                  participantUsername={participant.profile.username || 'this participant'}
                />
              )}
            </div>
          </DialogHeader>

          <div className="space-y-6">
            <Stats
              items={[
                { label: 'Points', value: (participant.total_points || 0).toLocaleString() },
                { label: 'Days in a row', value: participant.current_streak, note: `longest ${participant.longest_streak}` },
                { label: 'Days done', value: participant.completedDays, note: `of ${participant.totalDays}` },
              ]}
            />
            <DayCalendar
              from={challengeStartDate}
              to={challengeEndDate}
              onSelect={(date, day) => setSelectedDay({ date: day, entry: entryMap.get(date) || null })}
              statusOf={(day) =>
                getDayStatus({
                  day,
                  challengeStartDate,
                  challengeEndDate,
                  dailyEntry: entryMap.get(format(day, 'yyyy-MM-dd')) || null,
                  periodicCompletions: [],
                  metrics: challengeMetrics,
                })
              }
            />
            <p className="text-sm text-muted-foreground">Tap a day to see it.</p>
          </div>
        </DialogContent>
      </Dialog>

      {selectedDay && (
        <DayDetailModal
          date={selectedDay.date}
          entry={selectedDay.entry}
          username={participant.profile.username || 'Unknown User'}
          participantUserId={participant.user_id}
          currentUserId={currentUserId}
          challengeId={challengeId}
          challengeMetrics={challengeMetrics}
          isOpen={!!selectedDay}
          onClose={() => setSelectedDay(null)}
        />
      )}
    </>
  );
}
