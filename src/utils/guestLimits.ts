import { Alert, Platform } from 'react-native';

export const GUEST_MAX_TRANSACTIONS = 10;

/**
 * Hiển thị thông báo yêu cầu đăng ký/đăng nhập khi người dùng ở chế độ khách chạm vào tính năng giới hạn
 */
export function promptGuestUpgrade(featureLabel: string, onGoToAuth: () => void): void {
  const title = 'Giới hạn chế độ khách';
  const message = `Tính năng "${featureLabel}" chỉ khả dụng cho tài khoản đã đăng ký bằng số điện thoại.\n\nDữ liệu bạn đã nhập thử sẽ được giữ nguyên sau khi đăng ký!`;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const confirmed = window.confirm(`${title}\n\n${message}\n\nChuyển đến Đăng nhập / Đăng ký ngay?`);
    if (confirmed) {
      onGoToAuth();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: 'Để sau', style: 'cancel' },
    {
      text: 'Đăng ký / Đăng nhập',
      onPress: onGoToAuth,
    },
  ]);
}
