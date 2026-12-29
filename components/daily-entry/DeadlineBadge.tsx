'use client';

import { Badge } from '@/components/ui/badge';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getDeadlineStatus, getDeadlineText, DeadlineStatus } from '@/lib/utils/deadlines';
import { cn } from '@/lib/utils';

interface DeadlineBadgeProps {
  deadline?: string | null;
  completedAt?: string | null;
  className?: string;
}

export function DeadlineBadge({ deadline, completedAt, className }: DeadlineBadgeProps) {
  // If completed, show completion date
  if (completedAt) {
    const completedDate = new Date(completedAt);
    const formattedDate = completedDate.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
    return (
      <Badge variant="outline" className={cn('text-primary border-primary', className)}>
        <CheckCircle2 className="h-3 w-3 mr-1" />
        Completed {formattedDate}
      </Badge>
    );
  }

  // No deadline
  if (!deadline) {
    return (
      <Badge variant="outline" className={cn('text-muted-foreground', className)}>
        No deadline
      </Badge>
    );
  }

  const status = getDeadlineStatus(deadline);
  const text = getDeadlineText(deadline);

  const statusConfig: Record<DeadlineStatus, { variant: 'destructive' | 'outline' | 'secondary' | 'outline'; icon: typeof Clock; className: string }> = {
    overdue: {
      variant: 'destructive',
      icon: AlertTriangle,
      className: '',
    },
    due_today: {
      variant: 'outline',
      icon: AlertTriangle,
      className: 'bg-muted text-muted-foreground border-border',
    },
    due_soon: {
      variant: 'outline',
      icon: Clock,
      className: 'bg-muted text-muted-foreground border-border',
    },
    upcoming: {
      variant: 'secondary',
      icon: Clock,
      className: '',
    },
    no_deadline: {
      variant: 'outline',
      icon: Clock,
      className: 'text-muted-foreground',
    },
  };

  const config = statusConfig[status];
  const Icon = config.icon;

  // Use outline variant and apply custom classes for warning states
  // since shadcn Badge might not have a warning variant
  if (status === 'due_today' || status === 'due_soon') {
    return (
      <Badge variant="outline" className={cn(config.className, className)}>
        <Icon className="h-3 w-3 mr-1" />
        {text}
      </Badge>
    );
  }

  return (
    <Badge variant={config.variant} className={cn(config.className, className)}>
      <Icon className="h-3 w-3 mr-1" />
      {text}
    </Badge>
  );
}
