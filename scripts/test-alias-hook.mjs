import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function toFile(abs) {
  if (existsSync(abs)) return abs
  if (existsSync(`${abs}.ts`)) return `${abs}.ts`
  if (existsSync(`${abs}.tsx`)) return `${abs}.tsx`
  if (existsSync(join(abs, 'index.ts'))) return join(abs, 'index.ts')
  return abs
}

/** So `node --test` can import the `@/` paths the app uses, and extensionless `.ts`. */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const abs = toFile(join(root, specifier.slice(2)))
    return nextResolve(pathToFileURL(abs).href, context)
  }
  if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL) {
    const abs = fileURLToPath(new URL(specifier, context.parentURL))
    const file = toFile(abs)
    if (file !== abs) return nextResolve(pathToFileURL(file).href, context)
  }
  return nextResolve(specifier, context)
}
