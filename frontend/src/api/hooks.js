import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, errorMessage } from './client'

/** GET with caching. `key` groups queries for invalidation (usually the resource name). */
export function useApi(key, url, params, options = {}) {
  return useQuery({
    queryKey: [key, url, params ?? {}],
    queryFn: () => api.get(url, { params }).then((r) => r.data),
    enabled: url != null && (options.enabled ?? true),
    ...options,
  })
}

/**
 * Mutation helper: shows toasts and invalidates related query keys.
 *   const save = useApiMutation((body) => api.post('/athletes', body), { invalidate: ['athletes'], success: 'Сохранено' })
 */
export function useApiMutation(fn, { invalidate = [], success, onSuccess, onError } = {}) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (vars) => (await fn(vars))?.data,
    onSuccess: (data, vars) => {
      invalidate.forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
      if (success) toast.success(typeof success === 'function' ? success(data) : success)
      onSuccess?.(data, vars)
    },
    onError: (err) => {
      toast.error(errorMessage(err))
      onError?.(err)
    },
  })
}

/** CRUD helpers for a REST resource: create / update / remove with shared invalidation. */
export function useCrud(resource, url, { invalidate = [] } = {}) {
  const keys = [resource, ...invalidate]
  const create = useApiMutation((body) => api.post(url, body), { invalidate: keys, success: 'Создано' })
  const update = useApiMutation(({ id, ...body }) => api.patch(`${url}/${id}`, body), {
    invalidate: keys,
    success: 'Сохранено',
  })
  const remove = useApiMutation((id) => api.delete(`${url}/${id}`), { invalidate: keys, success: 'Удалено' })
  return { create, update, remove }
}
