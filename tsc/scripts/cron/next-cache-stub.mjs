// Stand-in for `next/cache` when lib code runs outside Next (scripts/cron/run.mjs).
// There is no data cache out here: unstable_cache just calls through, and a
// tag bust is a no-op. The runner busts Vercel's caches itself afterwards,
// through /api/cron/bust/.
export const unstable_cache = (fn) => fn
export const revalidateTag = () => {}
export const revalidatePath = () => {}
export const updateTag = () => {}
export const cacheTag = () => {}
export const cacheLife = () => {}
export const unstable_noStore = () => {}
