// Achievement System Types

export type AchievementCategory = 'streak' | 'points' | 'completion' | 'consistency' | 'custom';

export type AchievementTriggerType =
  | 'streak_days'
  | 'total_points'
  | 'entries_logged'
  | 'perfect_days'
  | 'completion_rate'
  | 'challenge_complete'
  | 'early_entries'
  | 'late_entries';

export interface Achievement {
  id: string;
  challenge_id: string | null;
  name: string;
  description: string;
  icon: string;
  category: AchievementCategory;
  trigger_type: AchievementTriggerType;
  trigger_value: number;
  is_hidden: boolean;
  display_order: number;
  created_at: string;
}

export interface EarnedAchievement {
  achievement_id: string;
  name: string;
  description: string;
  icon: string;
  category: AchievementCategory;
  earned_at: string;
  challenge_name?: string;
}

export interface ParticipantAchievement {
  id: string;
  participant_id: string;
  achievement_id: string;
  earned_at: string;
  notified: boolean;
}

export interface ParticipantStats {
  currentStreak: number;
  longestStreak: number;
  totalPoints: number;
  entriesCount: number;
  perfectDays: number;
  completionRate: number;
  earlyEntries: number;
  lateEntries: number;
  challengeComplete: boolean;
}

export interface AchievementWithProgress extends Achievement {
  earned: boolean;
  earned_at?: string;
  progress?: {
    current: number;
    target: number;
  };
}
