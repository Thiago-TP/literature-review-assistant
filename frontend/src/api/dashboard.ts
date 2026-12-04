import { api } from './client'
import type { DashboardGroup, DashboardStats } from '../types'

export const dashboardApi = {
  get: (projectId: number) => api.get<DashboardStats>(`/projects/${projectId}/dashboard`),
  /** The same summary for each spreadsheet the papers came from. */
  groups: (projectId: number) => api.get<DashboardGroup[]>(`/projects/${projectId}/dashboard/groups`),
}
