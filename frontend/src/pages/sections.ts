import { lazy } from 'react'

// Each section is its own file in the build, downloaded when first needed.
const load = {
  '/roadmap': () => import('./Roadmap'),
  '/roadmap/topic': () => import('./RoadmapTopic'),
  '/questions': () => import('./Questions'),
  '/platforms': () => import('./Platforms'),
  '/analytics': () => import('./Analytics'),
  '/revisions': () => import('./Revisions'),
  '/profile': () => import('./Profile'),
  '/settings': () => import('./Settings'),
  '/': () => import('./Dashboard'),
}
export const Questions = lazy(load['/questions'])
export const Platforms = lazy(load['/platforms'])
export const Analytics = lazy(load['/analytics'])
export const Revisions = lazy(load['/revisions'])
export const Profile = lazy(load['/profile'])
export const Settings = lazy(load['/settings'])
export const Dashboard = lazy(load['/'])

export const Roadmap = lazy(load['/roadmap'])
export const RoadmapTopic = lazy(load['/roadmap/topic'])

export const preloadPage = (to: string) => void load[to as keyof typeof load]?.()
export const preloadAllPages = () => Object.values(load).forEach((page) => void page())
