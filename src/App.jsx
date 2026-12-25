import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import AppLayout from './components/AppLayout'
import { useAppearance, useAuth } from './lib/useLocalState'

import Login from './pages/Login'
import Signup from './pages/Signup'
import ForgotPassword from './pages/ForgotPassword'
import Dashboard from './pages/Dashboard'
import Catalog from './pages/Catalog'
import CourseDetail from './pages/CourseDetail'
import MyCourses from './pages/MyCourses'
import Upload from './pages/Upload'
import Assessments from './pages/Assessments'
import Quiz from './pages/Quiz'
import ClassReveal from './pages/ClassReveal'
import Learn from './pages/Learn'
import Analysis from './pages/Analysis'
import Badges from './pages/Badges'
import Achievements from './pages/Achievements'
import Settings from './pages/Settings'
import Onboarding from './pages/Onboarding'

function Boot() {
  return (
    <div className="auth" style={{ placeItems: 'center', display: 'grid', minHeight: '100vh' }}>
      <span className="spinner" aria-label="Loading" />
    </div>
  )
}

function Shell({ children }) {
  return <AppLayout>{children}</AppLayout>
}

/** Signed-in check for the pages that have no sidebar, like the tour. */
function SignedIn({ children }) {
  const { user, ready } = useAuth()
  if (!ready) return <Boot />
  if (!user) return <Navigate to="/" replace />
  return children
}

/* Every feature stays closed until the class detection exam is submitted. */
function Protected({ children }) {
  const { user, ready } = useAuth()
  const location = useLocation()
  if (!ready) return <Boot />
  if (!user) return <Navigate to="/" replace state={{ from: location.pathname }} />
  if (!user.detectionDone) return <Navigate to="/onboarding" replace />
  return <Shell>{children}</Shell>
}

export default function App() {
  useAppearance()
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/forgot" element={<ForgotPassword />} />
      <Route path="/onboarding" element={<SignedIn><Onboarding /></SignedIn>} />
      <Route path="/dashboard" element={<Protected><Dashboard /></Protected>} />
      <Route path="/catalog" element={<Protected><Catalog /></Protected>} />
      <Route path="/catalog/:id" element={<Protected><CourseDetail /></Protected>} />
      <Route path="/courses" element={<Protected><MyCourses /></Protected>} />
      <Route path="/upload" element={<Protected><Upload /></Protected>} />
      <Route path="/assessments" element={<Protected><Assessments /></Protected>} />
      <Route path="/quiz/:kind" element={<SignedIn><Quiz /></SignedIn>} />
      <Route path="/reveal" element={<SignedIn><ClassReveal /></SignedIn>} />
      <Route path="/learn/:id" element={<Protected><Learn /></Protected>} />
      <Route path="/analysis" element={<Protected><Analysis /></Protected>} />
      <Route path="/badges" element={<Protected><Badges /></Protected>} />
      <Route path="/achievements" element={<Protected><Achievements /></Protected>} />
      <Route path="/settings" element={<Protected><Settings /></Protected>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
