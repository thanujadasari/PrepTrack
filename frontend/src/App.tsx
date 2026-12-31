import { useEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import Auth from './pages/Auth'
import { ForgotPassword, ResetPassword } from './pages/Password'
import Onboarding from './pages/Onboarding'
import { Roadmap, RoadmapTopic, Dashboard, Questions, Platforms, Analytics, Revisions, Profile, Settings } from './pages/sections'
import { ErrorNote, Spinner } from './components/ui'
import { useApi } from './lib/api'
import { authClient, ProfileContext } from './lib/session'
import type { Profile as ProfileData } from './lib/types'

// Protected area: needs a session, then finished onboarding.
function Protected() {
  const { data, isPending } = authClient.useSession()
  if (isPending) return <Spinner />
  return data ? <SignedIn /> : <Navigate to="/login" replace />
}
function SignedIn() {
  const { data: profile, error, reload } = useApi<ProfileData>('/profile')
  useEffect(() => { document.documentElement.classList.toggle('light', profile?.theme === 'light') }, [profile?.theme])
  if (!profile) return error ? <div className="p-6"><ErrorNote message={error} retry={reload} /></div> : <Spinner />
  return (
    <ProfileContext.Provider value={{ profile, reload }}>
      <Routes>
        {/* Leaves the setup screens as soon as the saved profile says they are finished. */}
        <Route path="welcome" element={profile.onboarded ? <Navigate to="/" replace /> : <Onboarding />} />
        <Route element={profile.onboarded ? <AppLayout /> : <Navigate to="/welcome" replace />}>
          <Route index element={<Dashboard />} />
          <Route path="roadmap" element={<Roadmap />} />
          <Route path="roadmap/:id" element={<RoadmapTopic />} />
          <Route path="questions" element={<Questions />} />
          <Route path="platforms" element={<Platforms />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="revisions" element={<Revisions />} />
          <Route path="profile" element={<Profile />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ProfileContext.Provider>
  )
}
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Auth key="login" mode="login" />} />
        <Route path="/register" element={<Auth key="register" mode="register" />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/*" element={<Protected />} />
      </Routes>
    </BrowserRouter>
  )
}
