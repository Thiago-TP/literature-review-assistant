import { useEffect, useState } from 'react'

/**
 * `value`, once it has stopped changing for `delayMs`. For work worth doing
 * when typing pauses rather than on every keystroke, such as a request.
 */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])
  return settled
}
