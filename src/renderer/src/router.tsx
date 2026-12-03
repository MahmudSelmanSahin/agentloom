import {
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect
} from '@tanstack/react-router'
import { Sidebar } from '@/components/sidebar'
import { queries, queryClient } from '@/lib/api'
import { EditAgentPage, NewAgentPage } from '@/routes/agents/editor'
import { AgentsPage } from '@/routes/agents/list'
import { OnboardingPage } from '@/routes/onboarding'
import { PlaceholderPage, type SectionKey } from '@/routes/placeholder'
import { SettingsPage } from '@/routes/settings'

const rootRoute = createRootRoute({
  component: () => (
    <div className="flex h-full">
      <Outlet />
    </div>
  )
})

const onboardingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/onboarding',
  component: OnboardingPage
})

// Everything except onboarding shares the sidebar layout.
const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  beforeLoad: async () => {
    const prefs = await queryClient.ensureQueryData(queries.preferences())
    if (!prefs.onboardingDone) throw redirect({ to: '/onboarding' })
  },
  component: () => (
    <>
      <Sidebar />
      <Outlet />
    </>
  )
})

const indexRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/agents' })
  }
})

const agentsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/agents',
  component: AgentsPage
})

const newAgentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/agents/new',
  component: NewAgentPage
})

const agentRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/agents/$agentId',
  component: function AgentRoute() {
    const { agentId } = agentRoute.useParams()
    return <EditAgentPage agentId={agentId} />
  }
})

const section = (key: Exclude<SectionKey, 'agents'>) =>
  createRoute({
    getParentRoute: () => appRoute,
    path: `/${key}`,
    component: () => <PlaceholderPage section={key} />
  })

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/settings',
  component: SettingsPage
})

const routeTree = rootRoute.addChildren([
  onboardingRoute,
  appRoute.addChildren([
    indexRoute,
    agentsRoute,
    newAgentRoute,
    agentRoute,
    section('flows'),
    section('runs'),
    section('triggers'),
    settingsRoute
  ])
])

// Hash history works with file:// URLs in the packaged app.
export const router = createRouter({ routeTree, history: createHashHistory() })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
