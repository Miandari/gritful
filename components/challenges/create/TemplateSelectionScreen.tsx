'use client';

import { useState } from 'react';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ChallengeTemplate, challengeTemplates, templateCategories } from '@/lib/templates/challengeTemplates';
import { TemplateCard } from './TemplateCard';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface TemplateSelectionScreenProps {
  onSelectTemplate: (template: ChallengeTemplate | null) => void;
}

export function TemplateSelectionScreen({ onSelectTemplate }: TemplateSelectionScreenProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [previewTemplate, setPreviewTemplate] = useState<ChallengeTemplate | null>(null);

  const filteredTemplates = selectedCategory === 'all'
    ? challengeTemplates
    : challengeTemplates.filter(t => t.category === selectedCategory);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button onClick={() => onSelectTemplate(null)}>Start from scratch</Button>
        <span className="text-muted-foreground">or change one of these to fit</span>
      </div>

      {/* Template Gallery */}
      <div>
        {/* Category Filter */}
        <div className="flex flex-wrap gap-2 mb-6">
          {templateCategories.map((category) => (
            <Button
              key={category.id}
              variant={selectedCategory === category.id ? 'default' : 'outline'}
              size="sm"
              onClick={() => setSelectedCategory(category.id)}
            >
              {category.name}
            </Button>
          ))}
        </div>

        {/* Template Grid */}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredTemplates.map((template) => (
            <TemplateCard
              key={template.id}
              template={template}
              onSelect={onSelectTemplate}
              onPreview={setPreviewTemplate}
            />
          ))}
        </div>
      </div>

      {/* Preview Dialog */}
      <Dialog open={!!previewTemplate} onOpenChange={() => setPreviewTemplate(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-2xl">{previewTemplate?.name}</DialogTitle>
            <DialogDescription>{previewTemplate?.description}</DialogDescription>
          </DialogHeader>

          {previewTemplate && (
            <div className="space-y-6 mt-4">
              <div>
                <h3 className="font-semibold mb-3">Tasks to Track</h3>
                <div className="space-y-3">
                  {previewTemplate.metrics.map((metric, idx) => (
                    <Card key={idx}>
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between">
                          <div>
                            <CardTitle className="text-base">{metric.name}</CardTitle>
                            <CardDescription className="text-xs mt-1">
                              Type: {metric.type}
                              {metric.required ? ' • Required' : ' • Optional'}
                            </CardDescription>
                          </div>
                          <Badge variant="secondary">{metric.points} pts</Badge>
                        </div>
                      </CardHeader>
                    </Card>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-semibold mb-2">Bonus Points</h3>
                <div className="space-y-2 text-sm">
                  {previewTemplate.settings.enable_streak_bonus && (
                    <div className="flex items-center justify-between p-2 bg-muted rounded">
                      <span>Streak Bonus</span>
                      <Badge variant="secondary">Up to +20%</Badge>
                    </div>
                  )}
                  {previewTemplate.settings.enable_perfect_day_bonus && (
                    <div className="flex items-center justify-between p-2 bg-muted rounded">
                      <span>Perfect Day Bonus</span>
                      <Badge variant="secondary">+{previewTemplate.settings.perfect_day_bonus_points} pts</Badge>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  onClick={() => {
                    onSelectTemplate(previewTemplate);
                    setPreviewTemplate(null);
                  }}
                  className="flex-1"
                >
                  Use This Template
                </Button>
                <Button variant="outline" onClick={() => setPreviewTemplate(null)}>
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
