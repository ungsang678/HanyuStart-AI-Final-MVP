import { ROUTE_PATHS } from './routes'

export const AUTH_ROUTES = ROUTE_PATHS

export const AUTH_ERROR_MESSAGES = {
  'auth/email-already-in-use': 'Email này đã được đăng ký.',
  'auth/invalid-email': 'Email không hợp lệ.',
  'auth/invalid-credential': 'Email hoặc mật khẩu chưa đúng.',
  'auth/user-not-found': 'Email hoặc mật khẩu chưa đúng.',
  'auth/wrong-password': 'Email hoặc mật khẩu chưa đúng.',
  'auth/weak-password': 'Mật khẩu cần có ít nhất 6 ký tự.',
  'auth/too-many-requests': 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau.',
  'auth/network-request-failed': 'Không thể kết nối mạng. Vui lòng kiểm tra lại kết nối.',
  'auth/expired-action-code': 'Liên kết đặt lại mật khẩu đã hết hạn.',
  'auth/invalid-action-code': 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã được sử dụng.',
  'auth/missing-action-code': 'Liên kết đặt lại mật khẩu thiếu mã xác thực.',
  'permission-denied': 'Bạn không có quyền thực hiện thao tác này.',
  unavailable: 'Dịch vụ đang tạm thời không khả dụng. Vui lòng thử lại.',
  default: 'Không thể xử lý yêu cầu. Vui lòng thử lại.',
}

export function mapAuthError(error) {
  return AUTH_ERROR_MESSAGES[error?.code] || AUTH_ERROR_MESSAGES.default
}