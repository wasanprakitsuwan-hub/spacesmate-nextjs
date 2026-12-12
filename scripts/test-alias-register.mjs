import { register } from 'node:module'

register(new URL('./test-alias-hook.mjs', import.meta.url), {
  parentURL: import.meta.url,
})
