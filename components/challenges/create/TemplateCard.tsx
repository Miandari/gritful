'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { ChallengeTemplate } from '@/lib/templates/challengeTemplates';
interface TemplateCardProps {
  template: ChallengeTemplate;
  onSelect: (template: ChallengeTemplate) => void;
  onPreview?: (template: ChallengeTemplate) => void;
}

export function TemplateCard({ template, onSelect, onPreview }: TemplateCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{template.name}</CardTitle>
        <CardDescription className="text-base">{template.description}</CardDescription>
      </CardHeader>
      <CardContent className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2">
        <Button onClick={() => onSelect(template)} size="sm">
          Use this
        </Button>
        {onPreview && (
          <Button onClick={() => onPreview(template)} variant="link" size="sm" className="px-0">
            See its {template.metrics.length} tasks
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
