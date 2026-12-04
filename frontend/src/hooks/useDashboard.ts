import { useQuery } from '@tanstack/react-query'
import { dashboardApi } from '../api/dashboard'

export function useDashboard(projectId: number) {
  return useQuery({ queryKey: ['projects', projectId, 'dashboard'], queryFn: () => dashboardApi.get(projectId) })
}

/**
 * The dashboard split by spreadsheet. Under the dashboard's key, so whatever
 * refreshes the dashboard refreshes this too; fetched only while asked for.
 */
export function useDashboardGroups(projectId: number, enabled: boolean) {
  return useQuery({
    queryKey: ['projects', projectId, 'dashboard', 'groups'],
    queryFn: () => dashboardApi.groups(projectId),
    enabled,
  })
}
