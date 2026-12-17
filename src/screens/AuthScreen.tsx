import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import {
  findUserByPhone,
  loginAsGuest,
  loginWithPhone,
  registerWithPhone,
} from '../database/db';

type AuthMode = 'login' | 'register';
type AuthStep = 'phone' | 'otp';

function normalizeVNPhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length === 11) {
    return '0' + digits.slice(2);
  }
  if (digits.length === 9 && /^[35789]/.test(digits)) {
    return '0' + digits;
  }
  return digits;
}

function isValidVNPhone(phone: string): boolean {
  return /^0[35789]\d{8}$/.test(phone);
}

function maskPhone(phone: string): string {
  if (phone.length < 7) return phone;
  return `${phone.slice(0, 4)} ••• ${phone.slice(-3)}`;
}

function generateOtpCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

export const AuthScreen: React.FC = () => {
  const { refreshAuth } = useApp();

  const [mode, setMode] = useState<AuthMode>('login');
  const [step, setStep] = useState<AuthStep>('phone');

  const [fullName, setFullName] = useState<string>('');
  const [phoneInput, setPhoneInput] = useState<string>('');
  const [normalizedPhone, setNormalizedPhone] = useState<string>('');

  const [otpInput, setOtpInput] = useState<string>('');
  const [generatedOtp, setGeneratedOtp] = useState<string>('');
  const [countdown, setCountdown] = useState<number>(0);

  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const otpInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Đếm ngược thời gian gửi lại OTP
  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleSwitchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStep('phone');
    setErrorMsg('');
    setOtpInput('');
    setCountdown(0);
  };

  // Bước 1: Kiểm tra số điện thoại & gửi mã OTP
  const handleSendOtp = () => {
    setErrorMsg('');
    const phone = normalizeVNPhone(phoneInput);

    if (mode === 'register' && fullName.trim().length < 2) {
      setErrorMsg('Vui lòng nhập họ và tên (tối thiểu 2 ký tự).');
      return;
    }

    if (!isValidVNPhone(phone)) {
      setErrorMsg('Số điện thoại không hợp lệ. Vui lòng nhập số di động Việt Nam (10 chữ số).');
      return;
    }

    const existing = findUserByPhone(phone);
    if (mode === 'login' && !existing) {
      setErrorMsg('Số điện thoại này chưa được đăng ký. Vui lòng chuyển sang tab Đăng ký.');
      return;
    }
    if (mode === 'register' && existing) {
      setErrorMsg('Số điện thoại này đã có tài khoản. Vui lòng chuyển sang tab Đăng nhập.');
      return;
    }

    setIsLoading(true);
    setTimeout(() => {
      const code = generateOtpCode();
      setNormalizedPhone(phone);
      setGeneratedOtp(code);
      setOtpInput('');
      setCountdown(60);
      setStep('otp');
      setIsLoading(false);
      setTimeout(() => otpInputRef.current?.focus(), 150);
    }, 350);
  };

  // Gửi lại mã OTP
  const handleResendOtp = () => {
    if (countdown > 0) return;
    const code = generateOtpCode();
    setGeneratedOtp(code);
    setOtpInput('');
    setErrorMsg('');
    setCountdown(60);
    otpInputRef.current?.focus();
  };

  // Bước 2: Xác thực OTP
  const handleVerifyOtp = () => {
    setErrorMsg('');
    if (otpInput.length !== 6) {
      setErrorMsg('Vui lòng nhập đủ 6 chữ số OTP.');
      return;
    }

    if (otpInput !== generatedOtp) {
      setErrorMsg('Mã OTP chưa chính xác. Vui lòng kiểm tra lại.');
      return;
    }

    setIsLoading(true);
    setTimeout(() => {
      try {
        if (mode === 'register') {
          registerWithPhone(normalizedPhone, fullName.trim());
        } else {
          loginWithPhone(normalizedPhone);
        }
        refreshAuth();
      } catch (e: any) {
        setErrorMsg(e?.message || 'Không thể hoàn tất xác thực. Vui lòng thử lại.');
      } finally {
        setIsLoading(false);
      }
    }, 250);
  };

  const handleGuestMode = () => {
    loginAsGuest();
    refreshAuth();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* HEADER THƯƠNG HIỆU */}
          <View style={styles.brandHeader}>
            <View style={styles.logoWrapper}>
              <Image
                source={require('../../assets/icon.png')}
                style={styles.logoImage}
                resizeMode="cover"
              />
            </View>
            <Text style={styles.brandTitle}>Quản Lý Chi Tiêu</Text>
            <Text style={styles.brandSubtitle}>
              {step === 'phone'
                ? 'Đăng nhập hoặc tạo tài khoản nhanh bằng số điện thoại'
                : `Xác thực mã OTP gửi đến ${maskPhone(normalizedPhone)}`}
            </Text>
          </View>

          {/* CARD FORM CHÍNH */}
          <View style={styles.authCard}>
            {/* CHUYỂN TAB ĐĂNG NHẬP / ĐĂNG KÝ */}
            {step === 'phone' && (
              <View style={styles.segmentContainer}>
                <TouchableOpacity
                  style={[styles.segmentBtn, mode === 'login' && styles.segmentBtnActive]}
                  onPress={() => handleSwitchMode('login')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[styles.segmentText, mode === 'login' && styles.segmentTextActive]}
                  >
                    Đăng nhập
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segmentBtn, mode === 'register' && styles.segmentBtnActive]}
                  onPress={() => handleSwitchMode('register')}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[styles.segmentText, mode === 'register' && styles.segmentTextActive]}
                  >
                    Đăng ký
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {/* BƯỚC 1: NHẬP SỐ ĐIỆN THOẠI */}
            {step === 'phone' ? (
              <View style={styles.formBody}>
                {mode === 'register' && (
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Họ và tên</Text>
                    <View style={styles.inputBox}>
                      <Ionicons
                        name="person-outline"
                        size={19}
                        color="#64748B"
                        style={styles.inputIcon}
                      />
                      <TextInput
                        style={styles.textInput}
                        value={fullName}
                        onChangeText={(t) => {
                          setFullName(t);
                          if (errorMsg) setErrorMsg('');
                        }}
                        placeholder="Ví dụ: Nguyễn Văn A"
                        placeholderTextColor="#94A3B8"
                        autoCapitalize="words"
                      />
                    </View>
                  </View>
                )}

                <View style={styles.fieldGroup}>
                  <Text style={styles.fieldLabel}>Số điện thoại</Text>
                  <View style={styles.phoneInputBox}>
                    <View style={styles.countryPrefix}>
                      <Text style={styles.flagText}>🇻🇳</Text>
                      <Text style={styles.prefixCode}>+84</Text>
                    </View>
                    <TextInput
                      style={styles.phoneInput}
                      value={phoneInput}
                      onChangeText={(t) => {
                        setPhoneInput(t.replace(/[^0-9+ ]/g, ''));
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="0912 345 678"
                      placeholderTextColor="#94A3B8"
                      keyboardType="phone-pad"
                      maxLength={14}
                      returnKeyType="done"
                      onSubmitEditing={handleSendOtp}
                    />
                    {phoneInput.length > 0 && (
                      <TouchableOpacity
                        onPress={() => setPhoneInput('')}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="close-circle" size={18} color="#94A3B8" />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                {!!errorMsg && (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={17} color="#DC2626" style={{ marginRight: 6 }} />
                    <Text style={styles.errorText}>{errorMsg}</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={[styles.primaryBtn, isLoading && styles.primaryBtnDisabled]}
                  onPress={handleSendOtp}
                  disabled={isLoading}
                  activeOpacity={0.85}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.primaryBtnText}>
                        {mode === 'login' ? 'Nhận mã OTP đăng nhập' : 'Nhận mã OTP đăng ký'}
                      </Text>
                      <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 8 }} />
                    </>
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              /* BƯỚC 2: NHẬP MÃ OTP 6 CHỮ SỐ */
              <View style={styles.formBody}>
                {/* BANNER MÃ OTP DEMO ĐỂ TEST NGAY */}
                <View style={styles.demoOtpBanner}>
                  <View style={styles.demoOtpLeft}>
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color="#1D4ED8" />
                    <Text style={styles.demoOtpText}>
                      Mã OTP thử nghiệm: <Text style={styles.demoOtpCode}>{generatedOtp}</Text>
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.autoFillBtn}
                    onPress={() => {
                      setOtpInput(generatedOtp);
                      setErrorMsg('');
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.autoFillBtnText}>Điền nhanh</Text>
                  </TouchableOpacity>
                </View>

                {/* 6 Ô NHẬP MÃ OTP */}
                <TouchableOpacity
                  activeOpacity={1}
                  onPress={() => otpInputRef.current?.focus()}
                  style={styles.otpContainer}
                >
                  {Array.from({ length: 6 }, (_, index) => {
                    const digit = otpInput[index] || '';
                    const isFocused = otpInput.length === index || (otpInput.length === 6 && index === 5);
                    return (
                      <View
                        key={index}
                        style={[
                          styles.otpBox,
                          digit ? styles.otpBoxFilled : null,
                          isFocused ? styles.otpBoxActive : null,
                        ]}
                      >
                        <Text style={styles.otpDigit}>{digit}</Text>
                      </View>
                    );
                  })}

                  {/* Input ẩn nhận nhập liệu & dán 6 số mượt mà */}
                  <TextInput
                    ref={otpInputRef}
                    style={styles.hiddenOtpInput}
                    value={otpInput}
                    onChangeText={(text) => {
                      const clean = text.replace(/\D/g, '').slice(0, 6);
                      setOtpInput(clean);
                      if (errorMsg) setErrorMsg('');
                    }}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    autoFocus
                  />
                </TouchableOpacity>

                {!!errorMsg && (
                  <View style={styles.errorBox}>
                    <Ionicons name="alert-circle" size={17} color="#DC2626" style={{ marginRight: 6 }} />
                    <Text style={styles.errorText}>{errorMsg}</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    (isLoading || otpInput.length < 6) && styles.primaryBtnDisabled,
                  ]}
                  onPress={handleVerifyOtp}
                  disabled={isLoading || otpInput.length < 6}
                  activeOpacity={0.85}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="shield-checkmark-outline" size={19} color="#FFFFFF" style={{ marginRight: 8 }} />
                      <Text style={styles.primaryBtnText}>
                        {mode === 'login' ? 'Xác nhận & Đăng nhập' : 'Hoàn tất đăng ký'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>

                {/* GỬI LẠI MÃ & ĐỔI SỐ */}
                <View style={styles.otpFooterActions}>
                  <TouchableOpacity
                    onPress={handleResendOtp}
                    disabled={countdown > 0}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.resendText,
                        countdown > 0 && styles.resendTextDisabled,
                      ]}
                    >
                      {countdown > 0
                        ? `Gửi lại mã sau ${countdown}s`
                        : 'Gửi lại mã OTP'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      setStep('phone');
                      setOtpInput('');
                      setErrorMsg('');
                    }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.changePhoneText}>Đổi số điện thoại</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>

          {/* CHẾ ĐỘ DÙNG THỬ KHÔNG CẦN ĐĂNG NHẬP */}
          <TouchableOpacity
            style={styles.guestBtn}
            onPress={handleGuestMode}
            activeOpacity={0.7}
          >
            <Text style={styles.guestBtnText}>Dùng ngay không cần đăng nhập</Text>
            <Ionicons name="chevron-forward" size={16} color="#64748B" />
          </TouchableOpacity>

          <Text style={styles.securityNote}>
            Dữ liệu chi tiêu được lưu trữ an toàn ngay trên thiết bị của bạn.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  keyboardView: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 28,
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  logoWrapper: {
    width: 76,
    height: 76,
    borderRadius: 22,
    overflow: 'hidden',
    marginBottom: 14,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 6,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  brandTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  brandSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 12,
  },
  authCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 3,
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
    marginBottom: 20,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 9,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 2,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  formBody: {
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 48,
  },
  inputIcon: {
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    fontWeight: '500',
  },
  phoneInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 10,
    height: 50,
  },
  countryPrefix: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 10,
    marginRight: 10,
    borderRightWidth: 1,
    borderRightColor: '#CBD5E1',
  },
  flagText: {
    fontSize: 18,
    marginRight: 4,
  },
  prefixCode: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
  },
  phoneInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    letterSpacing: 0.5,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    color: '#B91C1C',
    fontWeight: '500',
    lineHeight: 17,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    height: 50,
    borderRadius: 13,
    marginTop: 4,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  primaryBtnDisabled: {
    opacity: 0.55,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  demoOtpBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  demoOtpLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  demoOtpText: {
    fontSize: 13,
    color: '#1E40AF',
    fontWeight: '500',
  },
  demoOtpCode: {
    fontWeight: '800',
    letterSpacing: 1,
  },
  autoFillBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  autoFillBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  otpContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    position: 'relative',
    marginVertical: 6,
    gap: 8,
  },
  otpBox: {
    flex: 1,
    height: 52,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpBoxFilled: {
    borderColor: '#93C5FD',
    backgroundColor: '#FFFFFF',
  },
  otpBoxActive: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  otpDigit: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  hiddenOtpInput: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0.01,
  },
  otpFooterActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  resendText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  resendTextDisabled: {
    color: '#94A3B8',
    fontWeight: '500',
  },
  changePhoneText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  guestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    paddingVertical: 10,
    gap: 4,
  },
  guestBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  securityNote: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    marginTop: 8,
  },
});
