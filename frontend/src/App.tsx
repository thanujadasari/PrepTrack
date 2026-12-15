import { BrowserRouter, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import Auth from './pages/Auth'
import Dashboard from './pages/Dashboard'
import Questions from './pages/Questions'
import Platforms from './pages/Platforms'
import Analytics from './pages/Analytics'
import Revisions from './pages/Revisions'
import Settings from './pages/Settings'
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Auth mode="login" />} />
        <Route path="/register" element={<Auth mode="register" />} />
        <Route element={<AppLayout />}>
          <Route index element={<Dashboard />} /><Route path="questions" element={<Questions />} /><Route path="platforms" element={<Platforms />} />
          <Route path="analytics" element={<Analytics />} /><Route path="revisions" element={<Revisions />} /><Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
