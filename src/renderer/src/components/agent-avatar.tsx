import { Bot } from 'lucide-react'
import type { AgentColor } from '@shared/agents'
import { agentColorVar } from '@/lib/agent-colors'
import { cn } from '@/lib/utils'

export function AgentAvatar({ color, size = 'md' }: { color: AgentColor; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      style={{ backgroundColor: agentColorVar[color] }}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md text-white',
        size === 'md' ? 'size-7 [&_svg]:size-4' : 'size-5 [&_svg]:size-3.5'
      )}
    >
      <Bot />
    </span>
  )
}
