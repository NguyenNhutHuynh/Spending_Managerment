import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Alert,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import {
  addTransaction,
  getCategories,
  getTotalTransactionCount,
  getTransactions,
} from '../database/db';
import { Category, Transaction } from '../types';
import {
  calculateCycle,
  formatCurrency,
  formatDateDisplay,
  formatLocalISODateTime,
} from '../utils/dateCycle';
import { captureLocketPhoto, pickLocketPhotoFromLibrary } from '../utils/photoPicker';
import { GUEST_MAX_TRANSACTIONS, promptGuestUpgrade } from '../utils/guestLimits';

export const LocketScreen: React.FC = () => {
  const { dataVersion, notifyDataChanged, settings, authUser, logout } = useApp();

  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [rawAmount, setRawAmount] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [photoTransactions, setPhotoTransactions] = useState<Transaction[]>([]);

  const cycle = useMemo(
    () => calculateCycle(settings.cycle_start_day, 0),
    [settings.cycle_start_day]
  );

  useEffect(() => {
    try {
      const cats = getCategories('expense');
      setCategories(cats);
      if (cats.length > 0 && !selectedCategoryId) {
        setSelectedCategoryId(cats[0].id);
      }

      const txList = getTransactions({
        startDate: cycle.startISO,
        endDate: cycle.endISO,
      });
      setPhotoTransactions(txList.filter((t) => !!t.photo_uri));
    } catch (e) {
      console.error('Lỗi tải dữ liệu LocketScreen:', e);
    }
  }, [dataVersion, cycle.startISO, cycle.endISO]);

  const numericAmount = useMemo(() => {
    const clean = rawAmount.replace(/[^0-9]/g, '');
    return clean ? parseInt(clean, 10) : 0;
  }, [rawAmount]);

  const handleTakePhoto = async () => {
    const uri = await captureLocketPhoto();
    if (uri) setPhotoUri(uri);
  };

  const handlePickPhoto = async () => {
    const uri = await pickLocketPhotoFromLibrary();
    if (uri) setPhotoUri(uri);
  };

  const showNotice = (title: string, msg: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}\n\n${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const handleSaveMoment = () => {
    if (!photoUri) {
      showNotice('Chưa có ảnh', 'Hãy chụp ảnh món ăn hoặc hóa đơn trước khi lưu nhé!');
      return;
    }
    if (numericAmount <= 0) {
      showNotice('Chưa nhập số tiền', 'Vui lòng nhập số tiền cho khoảnh khắc này.');
      return;
    }
    if (!selectedCategoryId) {
      showNotice('Chưa chọn danh mục', 'Vui lòng chọn danh mục chi tiêu.');
      return;
    }

    if (authUser?.isGuest && getTotalTransactionCount() >= GUEST_MAX_TRANSACTIONS) {
      promptGuestUpgrade(`Tạo hơn ${GUEST_MAX_TRANSACTIONS} giao dịch`, logout);
      return;
    }

    try {
      addTransaction(
        selectedCategoryId,
        numericAmount,
        'expense',
        note.trim(),
        formatLocalISODateTime(new Date()),
        photoUri
      );
      setPhotoUri(null);
      setRawAmount('');
      setNote('');
      notifyDataChanged();
      showNotice('Đã lưu khoảnh khắc!', 'Khoản chi tiêu kèm ảnh đã được lưu vào sổ.');
    } catch {
      showNotice('Lỗi', 'Không thể lưu khoảnh khắc. Vui lòng thử lại.');
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
      keyboardShouldPersistTaps="handled"
    >
      {/* KHUNG CHỤP ẢNH LOCKET */}
      <View style={styles.locketFrame}>
        {photoUri ? (
          <View style={styles.previewWrap}>
            <Image source={{ uri: photoUri }} style={styles.previewImage} resizeMode="cover" />

            <View style={styles.topActions}>
              <TouchableOpacity style={styles.actionPill} onPress={handleTakePhoto}>
                <Ionicons name="camera-outline" size={16} color="#FFFFFF" />
                <Text style={styles.actionPillText}>Chụp lại</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionPill, { backgroundColor: 'rgba(220, 38, 38, 0.85)' }]}
                onPress={() => setPhotoUri(null)}
              >
                <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <View style={styles.captionOverlay}>
              <Text style={styles.overlayAmount}>
                {numericAmount > 0 ? `-${formatCurrency(numericAmount)}` : 'Nhập số tiền bên dưới'}
              </Text>
              {!!note && (
                <Text style={styles.overlayNote} numberOfLines={1}>
                  {note}
                </Text>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.emptyCameraBox}>
            <View style={styles.badge}>
              <Ionicons name="sparkles" size={13} color="#FBBF24" style={{ marginRight: 5 }} />
              <Text style={styles.badgeText}>Lưu giữ khoảnh khắc chi tiêu</Text>
            </View>

            <TouchableOpacity style={styles.shutterBtn} onPress={handleTakePhoto} activeOpacity={0.85}>
              <View style={styles.shutterInner}>
                <Ionicons name="camera" size={30} color="#0F172A" />
              </View>
            </TouchableOpacity>

            <Text style={styles.promptTitle}>Chụp ảnh món ăn, đồ uống, hóa đơn</Text>

            <TouchableOpacity style={styles.galleryBtn} onPress={handlePickPhoto} activeOpacity={0.75}>
              <Ionicons name="images-outline" size={16} color="#E2E8F0" style={{ marginRight: 6 }} />
              <Text style={styles.galleryBtnText}>Chọn ảnh từ thư viện</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* FORM NHẬP NHANH SỐ TIỀN & GHI CHÚ */}
      <View style={styles.formCard}>
        <Text style={styles.label}>Số tiền đã chi (VNĐ)</Text>
        <View style={styles.amountRow}>
          <TextInput
            style={styles.amountInput}
            value={numericAmount > 0 ? formatCurrency(numericAmount).replace(' đ', '') : ''}
            onChangeText={(t) => setRawAmount(t.replace(/[^0-9]/g, ''))}
            placeholder="0"
            placeholderTextColor="#CBD5E1"
            keyboardType="numeric"
          />
          <Text style={styles.currencyText}>đ</Text>
        </View>

        <View style={styles.quickChipsRow}>
          {[35000, 50000, 100000, 200000].map((val) => (
            <TouchableOpacity
              key={val}
              style={styles.quickChip}
              onPress={() => setRawAmount((numericAmount + val).toString())}
            >
              <Text style={styles.quickChipText}>+{val / 1000}k</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Chú thích ngắn (Caption)</Text>
        <TextInput
          style={styles.noteInput}
          value={note}
          onChangeText={setNote}
          placeholder="Ví dụ: Cơm tấm sườn bì, Trà sữa..."
          placeholderTextColor="#94A3B8"
        />

        <Text style={styles.label}>Danh mục</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catScroll}
        >
          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[
                  styles.catPill,
                  active && { backgroundColor: cat.color, borderColor: cat.color },
                ]}
                onPress={() => setSelectedCategoryId(cat.id)}
              >
                <Ionicons
                  name={(cat.icon || 'pricetag') as any}
                  size={15}
                  color={active ? '#FFFFFF' : cat.color}
                  style={{ marginRight: 5 }}
                />
                <Text style={[styles.catPillText, active && { color: '#FFFFFF' }]}>
                  {cat.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <TouchableOpacity style={styles.saveBtn} onPress={handleSaveMoment} activeOpacity={0.85}>
          <Ionicons name="send" size={17} color="#FFFFFF" style={{ marginRight: 8 }} />
          <Text style={styles.saveBtnText}>Lưu khoảnh khắc chi tiêu</Text>
        </TouchableOpacity>
      </View>

      {/* BỘ SƯU TẬP ẢNH TRONG KỲ */}
      <View style={styles.gallerySection}>
        <Text style={styles.gallerySectionTitle}>
          Khoảnh khắc kỳ này ({photoTransactions.length})
        </Text>
        {photoTransactions.length === 0 ? (
          <Text style={styles.emptyGalleryText}>
            Chưa có ảnh nào trong kỳ này. Hãy chụp bức ảnh đầu tiên nhé!
          </Text>
        ) : (
          <View style={styles.grid}>
            {photoTransactions.map((tx) => (
              <View key={tx.id} style={styles.gridItem}>
                <Image
                  source={{ uri: tx.photo_uri }}
                  style={styles.gridImage}
                  resizeMode="cover"
                />
                <View style={styles.gridOverlay}>
                  <Text style={styles.gridAmount} numberOfLines={1}>
                    -{formatCurrency(tx.amount)}
                  </Text>
                  <Text style={styles.gridDate} numberOfLines={1}>
                    {tx.note || formatDateDisplay(tx.transaction_date)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 90,
  },
  locketFrame: {
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    marginBottom: 14,
  },
  emptyCameraBox: {
    paddingVertical: 28,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    marginBottom: 18,
  },
  badgeText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '700',
  },
  shutterBtn: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 3.5,
    borderColor: '#FBBF24',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  shutterInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptTitle: {
    color: '#F1F5F9',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    textAlign: 'center',
  },
  galleryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  galleryBtnText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  previewWrap: {
    width: '100%',
    aspectRatio: 1,
    position: 'relative',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  topActions: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    gap: 8,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 14,
  },
  actionPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  captionOverlay: {
    position: 'absolute',
    bottom: 14,
    left: 16,
    right: 16,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  overlayAmount: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  overlayNote: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    marginBottom: 6,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    borderBottomWidth: 1.5,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 6,
    marginBottom: 10,
  },
  amountInput: {
    flex: 1,
    fontSize: 28,
    fontWeight: '800',
    color: '#DC2626',
    padding: 0,
  },
  currencyText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#94A3B8',
    marginLeft: 6,
  },
  quickChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  quickChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  noteInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 14,
  },
  catScroll: {
    gap: 8,
    marginBottom: 16,
  },
  catPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  catPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 14,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  gallerySection: {
    marginTop: 4,
  },
  gallerySectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  emptyGalleryText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 16,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridItem: {
    width: '48%',
    aspectRatio: 1,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  gridImage: {
    width: '100%',
    height: '100%',
  },
  gridOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 6,
    alignItems: 'center',
  },
  gridAmount: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  gridDate: {
    color: '#CBD5E1',
    fontSize: 10,
    marginTop: 1,
  },
});
