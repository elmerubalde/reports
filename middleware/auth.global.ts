import { useAuth } from '~/composables/useAuth'

const PUBLIC_PATHS = ['/login', '/']

// Global route guard: unauthenticated users are sent to /login with a
// `redirect` query pointing back to the URL they tried to open, so the
// login page can return them there after signing in.
//
// Client-only on purpose: the auth token lives in localStorage, which the
// server cannot read during SSR. A direct browser refresh of a protected
// URL is therefore handled by the onMounted check in app.vue, which does
// the same redirect on the client after hydration.
export default defineNuxtRouteMiddleware((to) => {
  if (import.meta.server) {
    return
  }

  const auth = useAuth()

  if (PUBLIC_PATHS.includes(to.path)) {
    if (to.path === '/login' && auth.isLoggedIn.value) {
      return navigateTo('/dashboard')
    }
    return
  }

  if (!auth.isLoggedIn.value) {
    return navigateTo({
      path: '/login',
      query: { redirect: to.fullPath }
    })
  }
})
