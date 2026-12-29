'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ParticipantDetailModal } from './ParticipantDetailModal';
import Link from 'next/link';
import { parseLocalDate, getLocalDateFromISO } from '@/lib/utils/dates';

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
  lastActivity: string | null;
  entries: any[];
}

interface ParticipantsLeaderboardProps {
  participants: Participant[];
  currentUserId: string;
  challengeId: string;
  challengeName: string;
  challengeCreatorId: string;
  challengeStartDateISO: string;  // Raw ISO timestamp from database
  challengeEndDateISO: string | null;  // Raw ISO timestamp from database
  challengeDurationDays: number | null;  // For calculating maxDays
  challengeMetrics: any[];
}

export function ParticipantsLeaderboard({
  participants,
  currentUserId,
  challengeId,
  challengeName,
  challengeCreatorId,
  challengeStartDateISO,
  challengeEndDateISO,
  challengeDurationDays,
  challengeMetrics
}: ParticipantsLeaderboardProps) {
  // Convert ISO timestamps to local dates ON THE CLIENT for correct user timezone
  const challengeStartDate = parseLocalDate(getLocalDateFromISO(challengeStartDateISO));
  const challengeEndDate = challengeEndDateISO
    ? parseLocalDate(getLocalDateFromISO(challengeEndDateISO))
    : new Date(2099, 11, 31);
  const [selectedParticipant, setSelectedParticipant] = useState<Participant | null>(null);

  // Calculate totalDays on CLIENT for correct timezone
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const rawTotalDays = Math.ceil(
    (today.getTime() - challengeStartDate.getTime()) / (1000 * 60 * 60 * 24)
  ) + 1;
  const isOngoing = challengeEndDateISO === null;
  const totalDays = isOngoing
    ? Math.max(rawTotalDays, 0)
    : Math.min(rawTotalDays, challengeDurationDays || 0);

  // Sort by total points, then by current streak
  const sortedParticipants = [...participants].sort((a, b) => {
    const pointsA = a.total_points || 0;
    const pointsB = b.total_points || 0;

    if (pointsB !== pointsA) {
      return pointsB - pointsA;
    }
    return b.current_streak - a.current_streak;
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Leaderboard</CardTitle>
        <CardDescription>See how everyone is doing</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="-mx-3 space-y-1">
          {sortedParticipants.map((participant, index) => {
            const isCurrentUser = participant.user_id === currentUserId;
            const totalPoints = participant.total_points || 0;

            return (
              <div
                key={participant.id}
                onClick={() => setSelectedParticipant(participant)}
                className={`flex cursor-pointer items-center justify-between rounded-xl px-3 py-3 transition-colors hover:bg-accent ${
                  isCurrentUser ? 'bg-muted' : ''
                }`}
              >
                <div className="flex items-center gap-3 flex-1">
                  <div className="flex items-center justify-center w-8">
                    <span className="font-serif text-xl font-semibold text-muted-foreground tabular-nums">{index + 1}</span>
                  </div>

                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/profile/${participant.profile.username || 'unknown'}`}
                        onClick={(e) => e.stopPropagation()}
                        className="font-medium underline underline-offset-4 decoration-1 hover:decoration-2"
                      >
                        {participant.profile.username || 'Unknown User'}
                      </Link>
                      {isCurrentUser && (
                        <Badge variant="secondary" className="text-xs">
                          You
                        </Badge>
                      )}
                    </div>
                    <div className="mt-0.5 text-sm text-muted-foreground">
                      {participant.current_streak} in a row {'\u00b7'} {participant.completedDays} of {totalDays} days
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="font-serif text-2xl font-semibold tabular-nums">{totalPoints}</div>
                  <div className="text-xs text-muted-foreground">points</div>
                </div>
              </div>
            );
          })}

          {sortedParticipants.length === 0 && (
            <div className="text-center py-8 text-muted-foreground">
              No participants yet
            </div>
          )}
        </div>
      </CardContent>

      {selectedParticipant && (
        <ParticipantDetailModal
          participant={{ ...selectedParticipant, totalDays }}
          currentUserId={currentUserId}
          challengeId={challengeId}
          challengeName={challengeName}
          challengeCreatorId={challengeCreatorId}
          challengeStartDate={challengeStartDate}
          challengeEndDate={challengeEndDate}
          challengeMetrics={challengeMetrics}
          isOpen={!!selectedParticipant}
          onClose={() => setSelectedParticipant(null)}
        />
      )}
    </Card>
  );
}
