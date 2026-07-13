import { realtimeDb } from '../firebase/firebase-app'

export function getRtdbHealthStatus() {
  return {
    configured: Boolean(realtimeDb),
    ready: Boolean(realtimeDb),
  }
}
