import { createContext, useContext } from 'react'
import { createAuthClient } from 'better-auth/react'
import type { Profile } from './types'

export const authClient = createAuthClient()
export const ProfileContext = createContext<{ profile: Profile; reload: () => void } | null>(null)
export const useProfile = () => useContext(ProfileContext)!
export async function logout() {
  await authClient.signOut()
  window.location.assign('/login')
}
