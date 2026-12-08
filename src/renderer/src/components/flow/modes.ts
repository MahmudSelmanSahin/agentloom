import { ArrowRight, GitBranch, Split, Users, type LucideIcon } from 'lucide-react'
import type { FlowMode } from '@shared/flows'

export const modeIcon: Record<FlowMode, LucideIcon> = {
  sequential: ArrowRight,
  parallel: Split,
  router: GitBranch,
  manager: Users
}
