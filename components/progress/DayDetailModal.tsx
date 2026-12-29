'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { DayDot } from '@/components/shared/DayDot';
import { PlusCircle } from 'lucide-react';
import Link from 'next/link';

interface DailyEntry {
  entry_date: string;
  is_completed: boolean;
  points_earned?: number;
  bonus_points?: number;
  submitted_at?: string;
  metric_data?: any;
  notes?: string;
}

interface DayDetailModalProps {
  date: Date;
  entry: DailyEntry | null;
  username: string;
  participantUserId: string;
  currentUserId: string;
  challengeId: string;
  challengeMetrics: any[];
  isOpen: boolean;
  onClose: () => void;
}

export function DayDetailModal({
  date,
  entry,
  username,
  participantUserId,
  currentUserId,
  challengeId,
  challengeMetrics,
  isOpen,
  onClose
}: DayDetailModalProps) {
  const totalPoints = entry ? (entry.points_earned || 0) + (entry.bonus_points || 0) : 0;
  const isLate = entry?.submitted_at && entry?.entry_date
    ? (() => {
        const submittedDate = new Date(entry.submitted_at);
        const submittedDateStr = `${submittedDate.getFullYear()}-${String(submittedDate.getMonth() + 1).padStart(2, '0')}-${String(submittedDate.getDate()).padStart(2, '0')}`;
        return submittedDateStr > entry.entry_date;
      })()
    : false;

  // Create a map of metric ID to metric details
  const metricMap = new Map(
    challengeMetrics.map(metric => [metric.id, metric])
  );

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl">
            {format(date, 'MMMM d, yyyy')}
          </DialogTitle>
          <DialogDescription>
            {username}&apos;s activity for this day
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="flex items-start gap-3">
            <DayDot status={entry?.is_completed ? 'completed' : entry ? 'partial' : 'missed'} className="mt-1 size-4" />
            <div>
              <p className="font-medium">
                {entry?.is_completed ? (isLate ? 'Done, logged late' : 'Done') : entry ? 'Part done' : 'Not logged'}
                {entry && totalPoints > 0 && ` \u00b7 ${totalPoints} points`}
              </p>
              {entry && (entry.bonus_points || 0) > 0 && (
                <p className="text-sm text-muted-foreground">
                  {entry.points_earned || 0} for tasks, {entry.bonus_points} bonus
                </p>
              )}
              {entry?.submitted_at && (
                <p className="text-sm text-muted-foreground">
                  Saved {format(new Date(entry.submitted_at), 'MMM d, h:mm a')}
                </p>
              )}
            </div>
          </div>

          {/* Log This Day Button */}
          {participantUserId === currentUserId && !entry?.is_completed && (
            <div className="flex justify-center">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href={`/challenges/${challengeId}/entries?date=${format(date, 'yyyy-MM-dd')}`}>
                  <PlusCircle className="mr-2 h-5 w-5" />
                  Log This Day
                </Link>
              </Button>
            </div>
          )}

          {/* Task Data */}
          {entry?.metric_data && Object.keys(entry.metric_data).length > 0 && (
            <div className="bg-card rounded-lg border p-4">
              <h3 className="mb-3 text-lg">
                Tasks
              </h3>
              <div className="space-y-3">
                {Object.entries(entry.metric_data).map(([metricId, value]: [string, any]) => {
                  const metric = metricMap.get(metricId);
                  const metricName = metric?.name || metricId.replace(/_/g, ' ');

                  // Format the value based on metric type
                  let displayValue = value?.toString() || 'N/A';
                  if (metric?.type === 'boolean') {
                    displayValue = value ? 'Yes' : 'No';
                  } else if (metric?.type === 'number') {
                    displayValue = typeof value === 'number' ? value.toLocaleString() : value;
                  } else if (metric?.type === 'duration') {
                    // Duration is stored in minutes
                    const hours = Math.floor(value / 60);
                    const minutes = value % 60;
                    displayValue = hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
                  } else if (metric?.type === 'choice') {
                    displayValue = Array.isArray(value) ? value.join(', ') : value;
                  } else if (typeof value === 'number') {
                    displayValue = value.toLocaleString();
                  }

                  return (
                    <div key={metricId} className="flex justify-between items-center py-2 border-b last:border-0">
                      <span className="text-muted-foreground font-medium">
                        {metricName}
                      </span>
                      <span className="font-semibold text-foreground">
                        {displayValue}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Notes */}
          {entry?.notes && (
            <div className="bg-card rounded-lg border p-4">
              <h3 className="font-semibold text-lg mb-3">Your private note</h3>
              <p className="text-foreground whitespace-pre-wrap">{entry.notes}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
