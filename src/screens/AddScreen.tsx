import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import {
  addTransaction,
  updateTransaction,
  getCategories,
  getTotalTransactionCount,
  getSavedAccounts,
  addSavedAccount,
  deleteSavedAccount,
} from '../database/db';
import { Category, SavedBankAccount, TransactionType } from '../types';
import { formatCurrency, formatLocalDateOnly, formatLocalISODateTime } from '../utils/dateCycle';
import { GUEST_MAX_TRANSACTIONS, promptGuestUpgrade } from '../utils/guestLimits';
import { parseBankTransferText } from '../utils/bankTransferParser';

export const AddScreen: React.FC = () => {
  const {
    dataVersion,
    notifyDataChanged,
    setActiveTab,
    editingTransaction,
    setEditingTransaction,
    duplicatingTransaction,
    setDuplicatingTransaction,
    prefilledDate,
    setPrefilledDate,
    authUser,
    logout,
  } = useApp();

  const [txType, setTxType] = useState<TransactionType>('expense');
  const [rawAmount, setRawAmount] = useState<string>('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [note, setNote] = useState<string>('');
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  // Tự động nhận diện chuyển khoản / STK ăn uống
  const [showTransferHelper, setShowTransferHelper] = useState<boolean>(false);
  const [transferText, setTransferText] = useState<string>('');
  const [savedAccounts, setSavedAccounts] = useState<SavedBankAccount[]>([]);
  const [detectedStkToSave, setDetectedStkToSave] = useState<string | null>(null);
  const [merchantNameInput, setMerchantNameInput] = useState<string>('');
  const [autoDetectMsg, setAutoDetectMsg] = useState<string>('');

  // Ngày giao dịch: 'today' | 'yesterday' | 'custom'
  const [dateOption, setDateOption] = useState<'today' | 'yesterday' | 'custom'>('today');
  const [customDate, setCustomDate] = useState<string>(formatLocalDateOnly(new Date()));

  // Điền thông tin khi đang chỉnh sửa hoặc nhân bản giao dịch
  useEffect(() => {
    if (editingTransaction) {
      setTxType(editingTransaction.type);
      setRawAmount(Math.round(editingTransaction.amount).toString());
      setSelectedCategoryId(editingTransaction.category_id);
      setNote(editingTransaction.note || '');
      setPhotoUri(editingTransaction.photo_uri || null);
      if (editingTransaction.transaction_date) {
        setCustomDate(formatLocalDateOnly(new Date(editingTransaction.transaction_date)));
        setDateOption('custom');
      }
    } else if (duplicatingTransaction) {
      setTxType(duplicatingTransaction.type);
      setRawAmount(Math.round(duplicatingTransaction.amount).toString());
      setSelectedCategoryId(duplicatingTransaction.category_id);
      setNote(duplicatingTransaction.note || '');
      setPhotoUri(duplicatingTransaction.photo_uri || null);
      setDateOption('today');
      setCustomDate(formatLocalDateOnly(new Date()));
    } else if (prefilledDate) {
      setCustomDate(prefilledDate);
      setDateOption('custom');
    }
  }, [editingTransaction, duplicatingTransaction, prefilledDate]);

  // Tải danh mục theo loại
  useEffect(() => {
    try {
      const cats = getCategories(txType);
      setCategories(cats);
      setSavedAccounts(getSavedAccounts());
      const sourceTx = editingTransaction || duplicatingTransaction;
      // Nếu không phải đang sửa/nhân bản hoặc danh mục cũ không còn thuộc loại này
      if (cats.length > 0) {
        if (!sourceTx || sourceTx.type !== txType) {
          setSelectedCategoryId(cats[0].id);
        }
      } else {
        setSelectedCategoryId(null);
      }
    } catch (e) {
      console.error('Lỗi lấy danh mục:', e);
    }
  }, [txType, dataVersion]);

  // Số tiền dạng số
  const numericAmount = useMemo(() => {
    const clean = rawAmount.replace(/[^0-9]/g, '');
    return clean ? parseInt(clean, 10) : 0;
  }, [rawAmount]);

  // Xử lý nút cộng nhanh số tiền
  const handleAddAmount = (extra: number) => {
    const nextVal = numericAmount + extra;
    setRawAmount(nextVal.toString());
  };

  // Xử lý thay đổi input số tiền
  const handleAmountChange = (text: string) => {
    const clean = text.replace(/[^0-9]/g, '');
    setRawAmount(clean);
  };

  // Xác định ngày lưu giao dịch
  const resolvedTransactionDate = useMemo(() => {
    const now = new Date();
    if (dateOption === 'today') {
      return formatLocalISODateTime(now);
    }
    if (dateOption === 'yesterday') {
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      return formatLocalISODateTime(yesterday);
    }
    // Ngày tùy chỉnh: customDate (YYYY-MM-DD) ghép với giờ hiện tại
    const [y, m, d] = customDate.split('-').map(Number);
    const resolved = new Date(
      y || now.getFullYear(),
      (m ? m - 1 : now.getMonth()),
      d || now.getDate(),
      now.getHours(),
      now.getMinutes(),
      now.getSeconds()
    );
    return formatLocalISODateTime(resolved);
  }, [dateOption, customDate]);

  // Hủy chỉnh sửa hoặc nhân bản
  const handleCancelEdit = () => {
    setEditingTransaction(null);
    setDuplicatingTransaction(null);
    setPrefilledDate(null);
    setRawAmount('');
    setNote('');
    setPhotoUri(null);
    setDateOption('today');
    setActiveTab('home');
  };

  const handleAnalyzeTransfer = (textToAnalyze?: string) => {
    const input = (textToAnalyze ?? transferText).trim();
    if (!input) {
      setAutoDetectMsg('');
      setDetectedStkToSave(null);
      return;
    }

    const expenseCats = getCategories('expense');
    const result = parseBankTransferText(input, savedAccounts, expenseCats);

    if (result.amount && result.amount > 0) {
      setRawAmount(result.amount.toString());
    }
    if (result.isFoodRelated) {
      setTxType('expense');
      if (result.suggestedCategoryId) {
        setSelectedCategoryId(result.suggestedCategoryId);
      }
    }
    if (result.suggestedNote) {
      setNote(result.suggestedNote);
    }

    if (result.matchedSavedAccount) {
      setAutoDetectMsg(
        `Đã nhận diện STK quen: ${result.matchedSavedAccount.merchant_name} -> Tự động ghi chú & chọn danh mục!`
      );
      setDetectedStkToSave(null);
    } else if (result.isFoodRelated) {
      setAutoDetectMsg('Đã nhận diện giao dịch Ăn uống -> Tự động chọn danh mục & điền ghi chú!');
      setDetectedStkToSave(result.accountNumber);
    } else if (result.amount || result.accountNumber) {
      setAutoDetectMsg('Đã trích xuất thông tin chuyển khoản vào biểu mẫu bên dưới.');
      setDetectedStkToSave(result.accountNumber);
    } else {
      setAutoDetectMsg('Không tìm thấy số tiền hoặc STK trong nội dung vừa dán.');
      setDetectedStkToSave(null);
    }
  };

  const handleSaveStkAccount = () => {
    if (!detectedStkToSave) return;
    const expenseCats = getCategories('expense');
    const foodCat =
      expenseCats.find((c) => c.name.toLowerCase().includes('ăn')) || expenseCats[0];
    if (!foodCat) return;

    const name = merchantNameInput.trim() || `Quán ăn (${detectedStkToSave.slice(-4)})`;
    addSavedAccount(detectedStkToSave, name, foodCat.id);
    setSavedAccounts(getSavedAccounts());
    setNote(`CK ${name} (STK ${detectedStkToSave})`);
    setTxType('expense');
    setSelectedCategoryId(foodCat.id);
    setDetectedStkToSave(null);
    setMerchantNameInput('');
    setAutoDetectMsg(`Đã lưu STK ${detectedStkToSave} (${name}) vào danh bạ Ăn uống!`);
  };

  const handleSelectSavedAccount = (acc: SavedBankAccount) => {
    setTxType('expense');
    setSelectedCategoryId(acc.category_id);
    setNote(`CK ${acc.merchant_name} (STK ${acc.account_number})`);
    setAutoDetectMsg(`Đã chọn quán quen: ${acc.merchant_name}`);
  };

  // Lưu hoặc Cập nhật giao dịch
  const handleSave = () => {
    if (numericAmount <= 0) {
      Alert.alert('Chưa nhập số tiền', 'Vui lòng nhập số tiền lớn hơn 0.');
      return;
    }

    if (!selectedCategoryId) {
      Alert.alert('Chưa chọn danh mục', 'Vui lòng chọn danh mục cho giao dịch.');
      return;
    }

    try {
      if (editingTransaction) {
        // Cập nhật giao dịch đã có
        updateTransaction(
          editingTransaction.id,
          selectedCategoryId,
          numericAmount,
          txType,
          note,
          resolvedTransactionDate,
          photoUri || ''
        );
        setEditingTransaction(null);
      } else {
        // Kiểm tra giới hạn chế độ khách trước khi thêm giao dịch mới
        if (authUser?.isGuest && getTotalTransactionCount() >= GUEST_MAX_TRANSACTIONS) {
          promptGuestUpgrade(`Tạo hơn ${GUEST_MAX_TRANSACTIONS} giao dịch`, logout);
          return;
        }

        // Thêm mới giao dịch
        addTransaction(
          selectedCategoryId,
          numericAmount,
          txType,
          note,
          resolvedTransactionDate,
          photoUri || undefined
        );
      }

      // Reset form
      setDuplicatingTransaction(null);
      setPrefilledDate(null);
      setRawAmount('');
      setNote('');
      setPhotoUri(null);
      setDateOption('today');

      // Thông báo cập nhật và chuyển về Trang chủ
      notifyDataChanged();
      setActiveTab('home');
    } catch (e) {
      Alert.alert('Lỗi', 'Không thể lưu giao dịch. Vui lòng thử lại.');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* BANNER CHẾ ĐỘ CHỈNH SỬA / NHÂN BẢN */}
        {editingTransaction && (
          <View style={styles.editingBanner}>
            <View style={styles.editingBannerLeft}>
              <Ionicons name="pencil-outline" size={18} color="#B45309" style={{ marginRight: 6 }} />
              <Text style={styles.editingBannerText}>
                Đang sửa giao dịch #{editingTransaction.id}
              </Text>
            </View>
            <TouchableOpacity onPress={handleCancelEdit} style={styles.cancelEditBtn}>
              <Text style={styles.cancelEditBtnText}>Hủy sửa</Text>
            </TouchableOpacity>
          </View>
        )}
        {!editingTransaction && duplicatingTransaction && (
          <View style={[styles.editingBanner, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
            <View style={styles.editingBannerLeft}>
              <Ionicons name="copy-outline" size={18} color="#1D4ED8" style={{ marginRight: 6 }} />
              <Text style={[styles.editingBannerText, { color: '#1D4ED8' }]}>
                Nhân bản giao dịch cho Hôm nay
              </Text>
            </View>
            <TouchableOpacity
              onPress={handleCancelEdit}
              style={[styles.cancelEditBtn, { backgroundColor: '#DBEAFE' }]}
            >
              <Text style={[styles.cancelEditBtnText, { color: '#1D4ED8' }]}>Hủy</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* HEADER CHUYỂN ĐỔI THU / CHI */}
        <View style={styles.segmentContainer}>
          <TouchableOpacity
            style={[
              styles.segmentButton,
              txType === 'expense' && styles.segmentButtonExpenseActive,
            ]}
            onPress={() => setTxType('expense')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="arrow-up-circle"
              size={18}
              color={txType === 'expense' ? '#FFFFFF' : '#64748B'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.segmentText,
                txType === 'expense' && styles.segmentTextActive,
              ]}
            >
              Khoản Chi
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentButton,
              txType === 'income' && styles.segmentButtonIncomeActive,
            ]}
            onPress={() => setTxType('income')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="arrow-down-circle"
              size={18}
              color={txType === 'income' ? '#FFFFFF' : '#64748B'}
              style={{ marginRight: 6 }}
            />
            <Text
              style={[
                styles.segmentText,
                txType === 'income' && styles.segmentTextActive,
              ]}
            >
              Khoản Thu
            </Text>
          </TouchableOpacity>
        </View>

        {/* TỰ ĐỘNG GHI CHÉP TỪ CHUYỂN KHOẢN / STK ĂN UỐNG */}
        <View style={styles.transferHelperWrap}>
          <TouchableOpacity
            style={styles.transferToggleBtn}
            onPress={() => setShowTransferHelper((v) => !v)}
            activeOpacity={0.75}
          >
            <View style={styles.transferToggleLeft}>
              <Ionicons name="card-outline" size={17} color="#2563EB" style={{ marginRight: 7 }} />
              <Text style={styles.transferToggleText}>
                Nhận diện chuyển khoản / STK ăn uống
              </Text>
            </View>
            <Ionicons
              name={showTransferHelper ? 'chevron-up' : 'chevron-down'}
              size={17}
              color="#64748B"
            />
          </TouchableOpacity>

          {showTransferHelper && (
            <View style={styles.transferBody}>
              <Text style={styles.transferHint}>
                Dán tin nhắn biến động số dư hoặc nhập STK người nhận. Nếu là STK ăn uống đã lưu hoặc có từ khóa quán ăn, app tự điền số tiền, danh mục Ăn uống và ghi chú!
              </Text>

              <TextInput
                style={styles.transferInput}
                value={transferText}
                onChangeText={setTransferText}
                placeholder="VD: -65,000 VND chuyển đến STK 19036888999 QUAN COM TAM..."
                placeholderTextColor="#94A3B8"
                multiline
              />

              <TouchableOpacity
                style={styles.parseBtn}
                onPress={() => handleAnalyzeTransfer()}
                activeOpacity={0.8}
              >
                <Ionicons name="flash" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.parseBtnText}>Tự động phân tích & điền</Text>
              </TouchableOpacity>

              {!!autoDetectMsg && (
                <View style={styles.detectBanner}>
                  <Ionicons name="checkmark-circle" size={16} color="#059669" style={{ marginRight: 6 }} />
                  <Text style={styles.detectBannerText}>{autoDetectMsg}</Text>
                </View>
              )}

              {detectedStkToSave && (
                <View style={styles.saveStkBox}>
                  <Text style={styles.saveStkTitle}>
                    Lưu STK {detectedStkToSave} vào danh bạ Ăn uống cho lần sau:
                  </Text>
                  <View style={styles.saveStkRow}>
                    <TextInput
                      style={styles.saveStkInput}
                      value={merchantNameInput}
                      onChangeText={setMerchantNameInput}
                      placeholder="Tên quán (VD: Bún bò Huế)"
                      placeholderTextColor="#94A3B8"
                    />
                    <TouchableOpacity style={styles.saveStkBtn} onPress={handleSaveStkAccount}>
                      <Text style={styles.saveStkBtnText}>Lưu STK</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {savedAccounts.length > 0 && (
                <View style={styles.savedAccountsSection}>
                  <Text style={styles.savedAccountsLabel}>STK quán ăn đã lưu (chạm để chọn):</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8 }}
                  >
                    {savedAccounts.map((acc) => (
                      <View key={acc.id} style={styles.savedAccChip}>
                        <TouchableOpacity onPress={() => handleSelectSavedAccount(acc)}>
                          <Text style={styles.savedAccChipText}>
                            {acc.merchant_name} • {acc.account_number.slice(-4)}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => {
                            deleteSavedAccount(acc.id);
                            setSavedAccounts(getSavedAccounts());
                          }}
                          style={{ marginLeft: 6 }}
                        >
                          <Ionicons name="close-circle" size={15} color="#94A3B8" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}
            </View>
          )}
        </View>

        {/* Ô NHẬP TIỀN LỚN & RÕ RÀNG */}
        <View style={styles.amountCard}>
          <Text style={styles.amountLabel}>Số tiền giao dịch</Text>
          <View style={styles.amountInputRow}>
            <TextInput
              style={[
                styles.amountInput,
                { color: txType === 'expense' ? '#DC2626' : '#059669' },
              ]}
              value={numericAmount > 0 ? formatCurrency(numericAmount).replace(' đ', '') : ''}
              onChangeText={handleAmountChange}
              placeholder="0"
              placeholderTextColor="#CBD5E1"
              keyboardType="numeric"
              maxLength={15}
            />
            <Text
              style={[
                styles.currencySymbol,
                { color: txType === 'expense' ? '#DC2626' : '#059669' },
              ]}
            >
              đ
            </Text>
          </View>

          {/* GỢI Ý MỆNH GIÁ NHANH */}
          <View style={styles.quickAddRow}>
            <TouchableOpacity
              style={styles.quickChip}
              onPress={() => handleAddAmount(50000)}
              activeOpacity={0.7}
            >
              <Text style={styles.quickChipText}>+50k</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickChip}
              onPress={() => handleAddAmount(100000)}
              activeOpacity={0.7}
            >
              <Text style={styles.quickChipText}>+100k</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickChip}
              onPress={() => handleAddAmount(200000)}
              activeOpacity={0.7}
            >
              <Text style={styles.quickChipText}>+200k</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.quickChip}
              onPress={() => handleAddAmount(500000)}
              activeOpacity={0.7}
            >
              <Text style={styles.quickChipText}>+500k</Text>
            </TouchableOpacity>

            {numericAmount > 0 && (
              <TouchableOpacity
                style={[styles.quickChip, styles.clearChip]}
                onPress={() => setRawAmount('')}
                activeOpacity={0.7}
              >
                <Ionicons name="close" size={16} color="#DC2626" />
                <Text style={styles.clearChipText}>Xóa</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* LƯỚI CHỌN DANH MỤC */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionCardHeader}>
            <Text style={styles.sectionTitle}>
              Chọn danh mục {txType === 'expense' ? 'chi' : 'thu'}
            </Text>
            <TouchableOpacity onPress={() => setActiveTab('settings')}>
              <Text style={styles.manageCategoryLink}>+ Thêm danh mục</Text>
            </TouchableOpacity>
          </View>

          {categories.length === 0 ? (
            <Text style={styles.noCategoryText}>
              Chưa có danh mục nào. Hãy vào Cài đặt để thêm danh mục mới.
            </Text>
          ) : (
            <View style={styles.categoryGrid}>
              {categories.map((cat) => {
                const isSelected = selectedCategoryId === cat.id;
                const iconName = (cat.icon || 'folder-outline') as any;

                return (
                  <TouchableOpacity
                    key={cat.id}
                    style={[
                      styles.categoryGridItem,
                      isSelected && {
                        borderColor: cat.color,
                        backgroundColor: `${cat.color}15`,
                      },
                    ]}
                    onPress={() => setSelectedCategoryId(cat.id)}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.catIconWrap,
                        { backgroundColor: cat.color },
                        isSelected && styles.catIconWrapSelected,
                      ]}
                    >
                      <Ionicons name={iconName} size={22} color="#FFFFFF" />
                    </View>
                    <Text
                      style={[
                        styles.categoryNameText,
                        isSelected && { color: '#0F172A', fontWeight: '700' },
                      ]}
                      numberOfLines={1}
                    >
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        {/* CHỌN THỜI GIAN GIAO DỊCH */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Thời gian giao dịch</Text>
          <View style={styles.dateSelectorRow}>
            <TouchableOpacity
              style={[
                styles.dateChip,
                dateOption === 'today' && styles.dateChipActive,
              ]}
              onPress={() => setDateOption('today')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="today-outline"
                size={16}
                color={dateOption === 'today' ? '#2563EB' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.dateChipText,
                  dateOption === 'today' && styles.dateChipTextActive,
                ]}
              >
                Hôm nay
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dateChip,
                dateOption === 'yesterday' && styles.dateChipActive,
              ]}
              onPress={() => setDateOption('yesterday')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="time-outline"
                size={16}
                color={dateOption === 'yesterday' ? '#2563EB' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.dateChipText,
                  dateOption === 'yesterday' && styles.dateChipTextActive,
                ]}
              >
                Hôm qua
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.dateChip,
                dateOption === 'custom' && styles.dateChipActive,
              ]}
              onPress={() => setDateOption('custom')}
              activeOpacity={0.7}
            >
              <Ionicons
                name="calendar-outline"
                size={16}
                color={dateOption === 'custom' ? '#2563EB' : '#64748B'}
                style={{ marginRight: 6 }}
              />
              <Text
                style={[
                  styles.dateChipText,
                  dateOption === 'custom' && styles.dateChipTextActive,
                ]}
              >
                Khác
              </Text>
            </TouchableOpacity>
          </View>

          {/* Ô nhập ngày tùy chỉnh nếu chọn Khác */}
          {dateOption === 'custom' && (
            <View style={styles.customDateInputWrap}>
              <Text style={styles.customDateHint}>Nhập ngày (định dạng YYYY-MM-DD):</Text>
              <TextInput
                style={styles.customDateInput}
                value={customDate}
                onChangeText={setCustomDate}
                placeholder="2026-11-18"
                placeholderTextColor="#94A3B8"
              />
            </View>
          )}
        </View>

        {/* Ô NHẬP GHI CHÚ */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Ghi chú (tùy chọn)</Text>
          <View style={styles.noteInputRow}>
            <Ionicons
              name="create-outline"
              size={20}
              color="#94A3B8"
              style={{ marginRight: 8, marginTop: 2 }}
            />
            <TextInput
              style={styles.noteInput}
              placeholder={
                txType === 'expense'
                  ? 'Ví dụ: Ăn trưa phở bò, Mua cà phê...'
                  : 'Ví dụ: Lương tháng, Thưởng dự án...'
              }
              placeholderTextColor="#94A3B8"
              value={note}
              onChangeText={setNote}
              maxLength={100}
            />
          </View>
        </View>

        {/* NÚT LƯU HOẶC CẬP NHẬT GIAO DỊCH */}
        <TouchableOpacity
          style={[
            styles.saveButton,
            { backgroundColor: txType === 'expense' ? '#DC2626' : '#059669' },
          ]}
          onPress={handleSave}
          activeOpacity={0.8}
        >
          <Ionicons
            name={editingTransaction ? 'sync-outline' : 'checkmark-circle'}
            size={22}
            color="#FFFFFF"
            style={{ marginRight: 8 }}
          />
          <Text style={styles.saveButtonText}>
            {editingTransaction
              ? `Cập nhật ${txType === 'expense' ? 'Khoản Chi' : 'Khoản Thu'}`
              : `Lưu ${txType === 'expense' ? 'Khoản Chi' : 'Khoản Thu'}`}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    minHeight: 0,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 90,
  },
  editingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  editingBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  editingBannerText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  cancelEditBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  cancelEditBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#B45309',
  },
  segmentContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 4,
    marginBottom: 16,
  },
  segmentButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
  },
  segmentButtonExpenseActive: {
    backgroundColor: '#DC2626',
  },
  segmentButtonIncomeActive: {
    backgroundColor: '#059669',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },
  amountCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    alignItems: 'center',
  },
  amountLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
    marginBottom: 8,
  },
  amountInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  amountInput: {
    fontSize: 34,
    fontWeight: '800',
    textAlign: 'center',
    minWidth: 120,
    padding: 0,
  },
  currencySymbol: {
    fontSize: 24,
    fontWeight: '700',
    marginLeft: 6,
  },
  quickAddRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
    marginTop: 4,
  },
  quickChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  clearChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderColor: '#FEE2E2',
    gap: 4,
  },
  clearChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#DC2626',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  manageCategoryLink: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2563EB',
  },
  noCategoryText: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    paddingVertical: 12,
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  categoryGridItem: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'transparent',
    marginBottom: 6,
  },
  catIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  catIconWrapSelected: {
    transform: [{ scale: 1.05 }],
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
    elevation: 3,
  },
  categoryNameText: {
    fontSize: 11,
    color: '#475569',
    textAlign: 'center',
  },
  dateSelectorRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dateChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dateChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
  dateChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#475569',
  },
  dateChipTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  customDateInputWrap: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  customDateHint: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 4,
  },
  customDateInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
    color: '#0F172A',
  },
  noteInputRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  noteInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    padding: 0,
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
    marginTop: 6,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  locketCard: {
    marginBottom: 14,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#1E293B',
  },
  locketEmptyBox: {
    paddingVertical: 20,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locketHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 14,
  },
  locketHeaderBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  shutterBtn: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 3,
    borderColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  shutterInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locketPromptText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#E2E8F0',
    marginBottom: 10,
    textAlign: 'center',
  },
  galleryPickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  galleryPickText: {
    fontSize: 12,
    color: '#CBD5E1',
    fontWeight: '500',
  },
  locketPreviewWrap: {
    width: '100%',
    height: 240,
    position: 'relative',
  },
  locketPreviewImage: {
    width: '100%',
    height: '100%',
  },
  locketTopActions: {
    position: 'absolute',
    top: 12,
    right: 12,
    flexDirection: 'row',
    gap: 8,
  },
  locketMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
  },
  locketMiniBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  locketOverlayPill: {
    position: 'absolute',
    bottom: 12,
    left: 14,
    right: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.76)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignItems: 'center',
  },
  locketOverlayAmount: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  locketOverlayCaption: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  transferHelperWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    overflow: 'hidden',
  },
  transferToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  transferToggleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  transferToggleText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  transferBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    gap: 10,
  },
  transferHint: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },
  transferInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
    minHeight: 54,
    textAlignVertical: 'top',
  },
  parseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingVertical: 9,
  },
  parseBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  detectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  detectBannerText: {
    flex: 1,
    fontSize: 12,
    color: '#065F46',
    fontWeight: '600',
  },
  saveStkBox: {
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    padding: 10,
    gap: 8,
  },
  saveStkTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E40AF',
  },
  saveStkRow: {
    flexDirection: 'row',
    gap: 8,
  },
  saveStkInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12,
    color: '#0F172A',
  },
  saveStkBtn: {
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  saveStkBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  savedAccountsSection: {
    gap: 6,
  },
  savedAccountsLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  savedAccChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  savedAccChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
});
