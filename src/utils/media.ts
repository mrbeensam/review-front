export const matches = (query: string) => window.matchMedia(query).matches
export const prefersReducedMotion = () => matches('(prefers-reduced-motion: reduce)')
export const finePointer = () => matches('(hover: hover) and (pointer: fine)')
