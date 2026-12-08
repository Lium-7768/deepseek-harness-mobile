export interface TouchPoint {
  pageX: number
  pageY: number
}

export function pinchDistance(a: TouchPoint, b: TouchPoint): number {
  const dx = a.pageX - b.pageX
  const dy = a.pageY - b.pageY
  return Math.hypot(dx, dy)
}

export function clampZoomScale(scale: number, min = 1, max = 4): number {
  if (!Number.isFinite(scale)) return min
  return Math.min(max, Math.max(min, scale))
}

export function horizontalSwipeDecision(
  dx: number,
  dy: number,
  threshold = 56,
): "left" | "right" | null {
  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.4) return null
  return dx < 0 ? "left" : "right"
}
