import { useMemo } from 'react'
import { useApi } from './hooks'

/** Shared reference data for selects/filters (cached 5 min). */
export function useRefs() {
  const opts = { staleTime: 5 * 60 * 1000 }
  const directions = useApi('directions', '/directions', null, opts)
  const branches = useApi('branches', '/branches', null, opts)
  const halls = useApi('halls', '/halls', null, opts)
  const coaches = useApi('coaches', '/coaches', null, opts)
  const groups = useApi('groups', '/groups', null, opts)

  return useMemo(() => {
    const list = (q) => q.data || []
    const byId = (q) => Object.fromEntries(list(q).map((x) => [x.id, x]))
    const options = (q, label = 'name') => list(q).map((x) => ({ value: x.id, label: x[label] }))
    return {
      directions: list(directions),
      branches: list(branches),
      halls: list(halls),
      coaches: list(coaches),
      groups: list(groups),
      directionById: byId(directions),
      branchById: byId(branches),
      hallById: byId(halls),
      coachById: byId(coaches),
      groupById: byId(groups),
      directionOptions: options(directions),
      branchOptions: options(branches),
      hallOptions: options(halls),
      coachOptions: options(coaches, 'full_name'),
      groupOptions: options(groups),
      loading: directions.isLoading || groups.isLoading,
    }
  }, [directions, branches, halls, coaches, groups])
}
