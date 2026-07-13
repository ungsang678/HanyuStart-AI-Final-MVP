export function formatUnreadNotificationCount(count) {
  const normalized = Math.max(0, Number(count || 0))
  if (!normalized) return ''
  return normalized > 99 ? '99+' : String(normalized)
}

export function resolveUnreadCountAfterRead(currentCount, wasUnread) {
  const normalized = Number(currentCount || 0)
  const safeCount = Number.isFinite(normalized) ? normalized : 0
  return wasUnread ? Math.max(safeCount - 1, 0) : Math.max(safeCount, 0)
}