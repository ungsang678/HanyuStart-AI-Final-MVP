import { USER_STATUSES } from '../../constants/roles'
import {
  adminListUsers as listUsers,
  adminListUsersPage as listUsersPage,
  adminUpdateUserStatus as updateUserStatus,
  getUserProfile,
} from './user-service'

export function adminListUsers() {
  return listUsers()
}

export function adminListUsersPage(options) {
  return listUsersPage(options)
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
