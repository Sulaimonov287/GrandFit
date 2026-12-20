import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './auth/AuthContext'
import { homeFor } from './auth/home'
import { AppLayout } from './components/layout/AppLayout'
import { LogoMark } from './components/layout/Logo'
import { Spinner } from './components/ui'

// Route-level code splitting
const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const AthletesList = lazy(() => import('./pages/athletes/AthletesList'))
const AthleteDetail = lazy(() => import('./pages/athletes/AthleteDetail'))
const Coaches = lazy(() => import('./pages/Coaches'))
const Groups = lazy(() => import('./pages/groups/Groups'))
const GroupDetail = lazy(() => import('./pages/groups/GroupDetail'))
const Schedule = lazy(() => import('./pages/Schedule'))
const Attendance = lazy(() => import('./pages/Attendance'))
const Subscriptions = lazy(() => import('./pages/Subscriptions'))
const Finance = lazy(() => import('./pages/finance/Finance'))
const Crm = lazy(() => import('./pages/Crm'))
const Stats = lazy(() => import('./pages/Stats'))
const Tournaments = lazy(() => import('./pages/tournaments/Tournaments'))
const TournamentDetail = lazy(() => import('./pages/tournaments/TournamentDetail'))
const Settings = lazy(() => import('./pages/settings/Settings'))
const PlatformDashboard = lazy(() => import('./pages/platform/PlatformDashboard'))
const PlatformClubs = lazy(() => import('./pages/platform/PlatformClubs'))
const PlatformUsers = lazy(() => import('./pages/platform/PlatformUsers'))
const PlatformSystem = lazy(() => import('./pages/platform/PlatformSystem'))
const ClubsDirectory = lazy(() => import('./pages/explore/Clubs'))
const CoachesDirectory = lazy(() => import('./pages/explore/Coaches'))
const Cabinet = lazy(() => import('./pages/cabinet/Cabinet'))
const MyDay = lazy(() => import('./pages/cabinet/MyDay'))
const MyPlans = lazy(() => import('./pages/cabinet/MyPlans'))
const Exercises = lazy(() => import('./pages/exercises/Exercises'))
const Workout = lazy(() => import('./pages/workout/Workout'))
const AiCoach = lazy(() => import('./pages/ai/AiCoach'))
const Plans = lazy(() => import('./pages/plans/Plans'))
const Chat = lazy(() => import('./pages/chat/Chat'))
const MyTeam = lazy(() => import('./pages/team/MyTeam'))
const Messages = lazy(() => import('./pages/messages/Messages'))
const PublicClub = lazy(() => import('./pages/public/PublicClub'))
const PublicPageLink = lazy(() => import('./pages/public/PublicPageLink'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Landing = lazy(() => import('./pages/landing/Landing'))
const Shop = lazy(() => import('./pages/market/Shop'))
const OrderPage = lazy(() => import('./pages/market/OrderPage'))
const ShopAdmin = lazy(() => import('./pages/market/ShopAdmin'))
const ProductPage = lazy(() => import('./pages/market/ProductPage'))
const MyProducts = lazy(() => import('./pages/market/MyProducts'))
const Checkout = lazy(() => import('./pages/pay/Checkout'))
const Account = lazy(() => import('./pages/account/Account'))

function FullscreenLoader() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4">
      <LogoMark className="size-12 animate-pulse" />
    </div>
  )
}

function RequireAuth({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullscreenLoader />
  if (!user && location.pathname === '/') return <Landing />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  return children
}

function Guard({ allow, children }) {
  const auth = useAuth()
  const ok = allow.some((a) => auth[a])
  return ok ? children : <Navigate to={homeFor(auth)} replace />
}

function Home() {
  const auth = useAuth()
  const target = homeFor(auth)
  return target === '/' ? <Dashboard /> : <Navigate to={target} replace />
}

export default function App() {
  return (
    <Suspense fallback={<FullscreenLoader />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/c/:slug" element={<PublicClub />} />
        <Route path="/welcome" element={<Landing />} />
        {/* open to guests: view only */}
        <Route path="/clubs" element={<ClubsDirectory />} />
        <Route path="/trainers" element={<CoachesDirectory />} />
        <Route path="/market" element={<Shop />} />
        <Route path="/market/order/:token" element={<OrderPage />} />
        <Route path="/market/product/:id" element={<ProductPage />} />
        <Route path="/pay/:token" element={<Checkout />} />

        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route
            index
            element={
              <Suspense fallback={<Spinner />}>
                <Home />
              </Suspense>
            }
          />
          <Route path="account" element={<Account />} />
          <Route path="cabinet" element={<Guard allow={['isMember']}><Cabinet /></Guard>} />
          <Route path="my-day" element={<Guard allow={['isMember', 'isHome']}><MyDay /></Guard>} />
          <Route path="my-plans" element={<Guard allow={['isMember', 'isHome']}><MyPlans /></Guard>} />
          <Route path="exercises" element={<Exercises />} />
          <Route path="workout" element={<Workout />} />
          <Route path="ai-coach" element={<Guard allow={['isMember', 'isHome', 'isStaff']}><AiCoach /></Guard>} />
          <Route path="plans" element={<Guard allow={['isStaff']}><Plans /></Guard>} />
          <Route path="messages" element={<Guard allow={['isStaff']}><Messages /></Guard>} />
          <Route path="my-team" element={<Guard allow={['isCoach']}><MyTeam /></Guard>} />
          <Route path="chat" element={<Guard allow={['isStaff', 'isMember']}><Chat /></Guard>} />
          <Route path="schedule" element={<Schedule />} />
          <Route path="attendance" element={<Guard allow={['isStaff']}><Attendance /></Guard>} />
          <Route path="athletes" element={<Guard allow={['isStaff']}><AthletesList /></Guard>} />
          <Route path="athletes/:id" element={<Guard allow={['isStaff']}><AthleteDetail /></Guard>} />
          <Route path="coaches" element={<Guard allow={['isAdmin']}><Coaches /></Guard>} />
          <Route path="groups" element={<Guard allow={['isStaff']}><Groups /></Guard>} />
          <Route path="groups/:id" element={<Guard allow={['isStaff']}><GroupDetail /></Guard>} />
          <Route path="subscriptions" element={<Guard allow={['isStaff']}><Subscriptions /></Guard>} />
          <Route path="finance" element={<Guard allow={['isAdmin']}><Finance /></Guard>} />
          <Route path="shop" element={<Guard allow={['isAdmin']}><ShopAdmin /></Guard>} />
          <Route path="my-products" element={<Guard allow={['isStaff', 'isMember']}><MyProducts /></Guard>} />
          <Route path="crm" element={<Guard allow={['isStaff']}><Crm /></Guard>} />
          <Route path="stats" element={<Guard allow={['isStaff']}><Stats /></Guard>} />
          <Route path="tournaments" element={<Tournaments />} />
          <Route path="tournaments/:id" element={<TournamentDetail />} />
          <Route path="settings" element={<Guard allow={['isAdmin']}><Settings /></Guard>} />
          <Route path="public-page" element={<Guard allow={['isAdmin']}><PublicPageLink /></Guard>} />
          <Route path="platform" element={<Guard allow={['isSuper']}><PlatformDashboard /></Guard>} />
          <Route path="platform/clubs" element={<Guard allow={['isSuper']}><PlatformClubs /></Guard>} />
          <Route path="platform/users" element={<Guard allow={['isSuper']}><PlatformUsers /></Guard>} />
          <Route path="platform/system" element={<Guard allow={['isSuper']}><PlatformSystem /></Guard>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
