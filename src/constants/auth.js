import { ROUTE_PATHS } from './routes'

export const AUTH_ROUTES = ROUTE_PATHS

export const AUTH_ERROR_MESSAGES = {
  'auth/email-already-in-use': 'Email này đã được đăng ký.',
  'auth/invalid-email': 'Email không hợp lệ.',
  'auth/missing-email': 'Vui lòng nhập email.',
  'auth/invalid-credential': 'Email hoặc mật khẩu chưa đúng.',
  'auth/user-not-found': 'Email hoặc mật khẩu chưa đúng.',
  'auth/wrong-password': 'Email hoặc mật khẩu chưa đúng.',
  'auth/user-disabled': 'Tài khoản đăng nhập này đã bị vô hiệu hóa.',
  'auth/operation-not-allowed': 'Phương thức Email/Mật khẩu chưa được bật trong Firebase Authentication.',
  'auth/invalid-recipient-email': 'Địa chỉ nhận email không hợp lệ.',
  'auth/invalid-sender': 'Cấu hình người gửi email Firebase không hợp lệ.',
  'auth/invalid-message-payload': 'Mẫu email Firebase đang có cấu hình không hợp lệ.',
  'auth/weak-password': 'Mật khẩu cần có ít nhất 6 ký tự.',
  'auth/too-many-requests': 'Bạn thao tác quá nhiều lần. Vui lòng thử lại sau.',
  'auth/network-request-failed': 'Không thể kết nối mạng. Vui lòng kiểm tra lại kết nối.',
  'auth/expired-action-code': 'Liên kết đã hết hạn. Vui lòng yêu cầu một liên kết mới.',
  'auth/invalid-action-code': 'Liên kết không hợp lệ hoặc đã được sử dụng.',
  'auth/missing-action-code': 'Liên kết thiếu mã xác thực.',
  'auth/no-current-user': 'Bạn cần đăng nhập để thực hiện thao tác này.',
  'auth/requires-recent-login': 'Vui lòng đăng nhập lại trước khi thực hiện thao tác bảo mật.',
  'auth/unauthorized-continue-uri': 'Địa chỉ quay lại chưa được cho phép trong Firebase Authentication.',
  'auth/invalid-continue-uri': 'Địa chỉ quay lại trong email không hợp lệ.',
  'auth/missing-continue-uri': 'Thiếu địa chỉ quay lại sau thao tác email.',
  'permission-denied': 'Bạn không có quyền thực hiện thao tác này.',
  unavailable: 'Dịch vụ đang tạm thời không khả dụng. Vui lòng thử lại.',
  default: 'Không thể xử lý yêu cầu. Vui lòng thử lại.',
}

export function mapAuthError(error) {
  return AUTH_ERROR_MESSAGES[error?.code] || AUTH_ERROR_MESSAGES.default
}
