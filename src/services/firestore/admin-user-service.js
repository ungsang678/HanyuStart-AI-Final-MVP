import { USER_STATUSES } from '../../constants/roles'
import {
  adminListUsers as listUsers,
  adminUpdateUserStatus as updateUserStatus,
  getUserProfile,
} from './user-service'

export function adminListUsers() {
  return listUsers()
}

export function adminGetUser(uid) {
  return getUserProfile(uid)
}

export function adminUpdateUserStatus(uid, status) {
  return updateUserStatus(uid, status)
}

export function adminBlockUser(uid) {
  return updateUserStatus(uid, USER_STATUSES.BLOCKED)
}

export function adminUnblockUser(uid) {
  return updateUserStatus(uid, USER_STATUSES.ACTIVE)
}
