'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { PostUpdateModal } from './PostUpdateModal'

interface PostUpdateButtonProps {
  challengeId: string
  participantCount: number
}

export function PostUpdateButton({ challengeId, participantCount }: PostUpdateButtonProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <Button onClick={() => setIsOpen(true)} variant="outline" size="sm">
        Post an update
      </Button>

      <PostUpdateModal
        challengeId={challengeId}
        participantCount={participantCount}
        open={isOpen}
        onOpenChange={setIsOpen}
      />
    </>
  )
}
