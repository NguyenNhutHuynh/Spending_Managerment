import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import {
  addSavingsGoal,
  deleteSavingsGoal,
  getSavingsGoals,
  updateSavingsGoalAmount,
} from '../database/db';
import { SavingsGoal } from '../types';
import { formatCurrency } from '../utils/dateCycle';
import { promptGuestUpgrade } from '../utils/guestLimits';

const GOAL_ICONS = ['shield-checkmark', 'airplane', 'phone-portrait', 'home', 'car', 'gift', 'school', 'heart'];
const GOAL_COLORS = ['#2563EB', '#10B981', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4'];

export const GoalsScreen: React.FC = () => {
  const { dataVersion, notifyDataChanged, authUser, logout } = useApp();

  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);

  const [goalName, setGoalName] = useState<string>('');
  const [targetInput, setTargetInput] = useState<string>('');
  const [selectedIcon, setSelectedIcon] = useState<string>(GOAL_ICONS[0]);
  const [selectedColor, setSelectedColor] = useState<string>(GOAL_COLORS[0]);

  const loadGoals = () => {
    try {
      setGoals(getSavingsGoals());
    } catch (e) {
      console.error('Lỗi tải mục tiêu tiết kiệm:', e);
    }
  };

  useEffect(() => {
    loadGoals();
  }, [dataVersion]);

  const totalSaved = useMemo(
    () => goals.reduce((sum, g) => sum + g.current_amount, 0),
    [goals]
  );

  const completedCount = useMemo(
    () => goals.filter((g) => g.target_amount > 0 && g.current_amount >= g.target_amount).length,
    [goals]
  );

  const showNotice = (title: string, msg: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}\n\n${msg}`);
    } else {
      Alert.alert(title, msg);
    }
  };

  const handleOpenCreate = () => {
    if (authUser?.isGuest && goals.length >= 1) {
      promptGuestUpgrade('Tạo nhiều mục tiêu tiết kiệm', logout);
      return;
    }
    setShowCreateForm((v) => !v);
  };

  const handleCreateGoal = () => {
    if (authUser?.isGuest && goals.length >= 1) {
      promptGuestUpgrade('Tạo nhiều mục tiêu tiết kiệm', logout);
      return;
    }

    const targetNum = parseFloat(targetInput.replace(/[^0-9]/g, '')) || 0;
    if (!goalName.trim()) {
      showNotice('Thiếu tên mục tiêu', 'Vui lòng nhập tên mục tiêu tiết kiệm.');
      return;
    }
    if (targetNum <= 0) {
      showNotice('Số tiền chưa hợp lệ', 'Vui lòng nhập số tiền mục tiêu lớn hơn 0.');
      return;
    }

    try {
      addSavingsGoal(goalName.trim(), targetNum, selectedIcon, selectedColor);
      setGoalName('');
      setTargetInput('');
      setShowCreateForm(false);
      notifyDataChanged();
    } catch {
      showNotice('Lỗi', 'Không thể tạo mục tiêu mới.');
    }
  };

  const handleDeposit = (goal: SavingsGoal, delta: number) => {
    const nextAmount = Math.max(0, goal.current_amount + delta);
    updateSavingsGoalAmount(goal.id, nextAmount);
    notifyDataChanged();
  };

  const handleDeleteGoal = (goal: SavingsGoal) => {
    const confirmMsg = `Bạn có chắc chắn muốn xóa mục tiêu "${goal.name}" không?`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(confirmMsg)) {
        deleteSavingsGoal(goal.id);
        notifyDataChanged();
      }
      return;
    }

    Alert.alert('Xóa mục tiêu', confirmMsg, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => {
          deleteSavingsGoal(goal.id);
          notifyDataChanged();
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
      keyboardShouldPersistTaps="handled"
    >
      {/* HEADER TỔNG QUAN TIẾT KIỆM */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryTopRow}>
          <View>
            <Text style={styles.summaryLabel}>Tổng quỹ mục tiêu đã tích lũy</Text>
            <Text style={styles.summaryAmount}>{formatCurrency(totalSaved)}</Text>
          </View>
          <View style={styles.trophyBadge}>
            <Ionicons name="flag" size={24} color="#FFFFFF" />
          </View>
        </View>
        <View style={styles.summaryMetaRow}>
          <Text style={styles.summaryMetaText}>
            Đang theo dõi: {goals.length} mục tiêu • Hoàn thành: {completedCount}
          </Text>
        </View>
      </View>

      {/* NÚT THÊM MỤC TIÊU MỚI */}
      <TouchableOpacity
        style={styles.addToggleBtn}
        onPress={handleOpenCreate}
        activeOpacity={0.85}
      >
        <Ionicons
          name={showCreateForm ? 'chevron-up-circle-outline' : 'add-circle-outline'}
          size={20}
          color="#FFFFFF"
          style={{ marginRight: 8 }}
        />
        <Text style={styles.addToggleBtnText}>
          {showCreateForm ? 'Đóng biểu mẫu' : 'Tạo mục tiêu tiết kiệm mới'}
        </Text>
      </TouchableOpacity>

      {/* FORM TẠO MỤC TIÊU */}
      {showCreateForm && (
        <View style={styles.formCard}>
          <Text style={styles.formTitle}>Mục tiêu mới</Text>

          <Text style={styles.inputLabel}>Tên mục tiêu</Text>
          <TextInput
            style={styles.input}
            value={goalName}
            onChangeText={setGoalName}
            placeholder="Ví dụ: Quỹ dự phòng, Du lịch Đà Lạt..."
            placeholderTextColor="#94A3B8"
          />

          <Text style={styles.inputLabel}>Số tiền mục tiêu (VNĐ)</Text>
          <View style={styles.amountRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              value={targetInput}
              onChangeText={(t) => setTargetInput(t.replace(/[^0-9]/g, ''))}
              keyboardType="numeric"
              placeholder="10000000"
              placeholderTextColor="#94A3B8"
            />
            <Text style={styles.amountPreview}>
              {formatCurrency(parseFloat(targetInput) || 0)}
            </Text>
          </View>

          <Text style={styles.inputLabel}>Biểu tượng & Màu sắc</Text>
          <View style={styles.pickerRow}>
            {GOAL_ICONS.map((icon) => {
              const active = selectedIcon === icon;
              return (
                <TouchableOpacity
                  key={icon}
                  style={[styles.iconChip, active && { backgroundColor: selectedColor, borderColor: selectedColor }]}
                  onPress={() => setSelectedIcon(icon)}
                >
                  <Ionicons name={icon as any} size={18} color={active ? '#FFFFFF' : '#475569'} />
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.pickerRow}>
            {GOAL_COLORS.map((color) => {
              const active = selectedColor === color;
              return (
                <TouchableOpacity
                  key={color}
                  style={[styles.colorDot, { backgroundColor: color }]}
                  onPress={() => setSelectedColor(color)}
                >
                  {active && <Ionicons name="checkmark" size={14} color="#FFFFFF" />}
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity style={styles.saveGoalBtn} onPress={handleCreateGoal} activeOpacity={0.85}>
            <Text style={styles.saveGoalBtnText}>Lưu mục tiêu</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* DANH SÁCH MỤC TIÊU */}
      {goals.length === 0 ? (
        <View style={styles.emptyCard}>
          <Ionicons name="flag-outline" size={50} color="#CBD5E1" />
          <Text style={styles.emptyTitle}>Chưa có mục tiêu tiết kiệm nào</Text>
          <Text style={styles.emptySub}>
            Hãy đặt mục tiêu đầu tiên (ví dụ: Quỹ dự phòng, Mua sắm, Du lịch) để tích lũy từng ngày.
          </Text>
        </View>
      ) : (
        <View style={styles.goalList}>
          {goals.map((goal) => {
            const percent =
              goal.target_amount > 0
                ? Math.min(100, Math.round((goal.current_amount / goal.target_amount) * 100))
                : 0;
            const isCompleted = goal.target_amount > 0 && goal.current_amount >= goal.target_amount;
            const remaining = Math.max(0, goal.target_amount - goal.current_amount);

            return (
              <View key={goal.id} style={styles.goalCard}>
                <View style={styles.goalHeader}>
                  <View style={[styles.goalIconWrap, { backgroundColor: goal.color }]}>
                    <Ionicons name={goal.icon as any} size={20} color="#FFFFFF" />
                  </View>
                  <View style={styles.goalTitleWrap}>
                    <View style={styles.goalTitleRow}>
                      <Text style={styles.goalName} numberOfLines={1}>
                        {goal.name}
                      </Text>
                      {isCompleted && (
                        <View style={styles.completedBadge}>
                          <Text style={styles.completedBadgeText}>Đạt mục tiêu</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.goalSub}>
                      {formatCurrency(goal.current_amount)} / {formatCurrency(goal.target_amount)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => handleDeleteGoal(goal)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons name="trash-outline" size={18} color="#94A3B8" />
                  </TouchableOpacity>
                </View>

                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${percent}%`,
                        backgroundColor: isCompleted ? '#10B981' : goal.color,
                      },
                    ]}
                  />
                </View>

                <View style={styles.goalFooterRow}>
                  <Text style={styles.remainingText}>
                    {isCompleted
                      ? 'Tuyệt vời! Bạn đã hoàn thành mục tiêu này.'
                      : `Còn thiếu ${formatCurrency(remaining)}`}
                  </Text>
                  <Text style={[styles.percentText, { color: isCompleted ? '#10B981' : goal.color }]}>
                    {percent}%
                  </Text>
                </View>

                <View style={styles.quickDepositRow}>
                  {[
                    { label: '+100k', delta: 100000 },
                    { label: '+500k', delta: 500000 },
                    { label: '+1 triệu', delta: 1000000 },
                    { label: '-100k', delta: -100000 },
                  ].map((item) => (
                    <TouchableOpacity
                      key={item.label}
                      style={[
                        styles.depositChip,
                        item.delta < 0 && styles.withdrawChip,
                      ]}
                      onPress={() => handleDeposit(goal, item.delta)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.depositChipText,
                          item.delta < 0 && styles.withdrawChipText,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      )}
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
  summaryCard: {
    backgroundColor: '#0F766E',
    borderRadius: 20,
    padding: 20,
    marginBottom: 14,
    shadowColor: '#0F766E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 5,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#CCFBF1',
    fontWeight: '600',
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  summaryAmount: {
    fontSize: 26,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  trophyBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 14,
    padding: 10,
  },
  summaryMetaRow: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
  },
  summaryMetaText: {
    fontSize: 12,
    color: '#99F6E4',
    fontWeight: '500',
  },
  addToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    borderRadius: 14,
    paddingVertical: 13,
    marginBottom: 14,
  },
  addToggleBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  formTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 12,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  amountPreview: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  pickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  iconChip: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveGoalBtn: {
    backgroundColor: '#059669',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  saveGoalBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
    marginTop: 12,
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  goalList: {
    gap: 12,
  },
  goalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  goalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  goalIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  goalTitleWrap: {
    flex: 1,
  },
  goalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  goalName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    flexShrink: 1,
  },
  completedBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  completedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#15803D',
  },
  goalSub: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  goalFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  remainingText: {
    fontSize: 12,
    color: '#64748B',
    flex: 1,
  },
  percentText: {
    fontSize: 13,
    fontWeight: '800',
    marginLeft: 8,
  },
  quickDepositRow: {
    flexDirection: 'row',
    gap: 8,
  },
  depositChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
  },
  depositChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  withdrawChip: {
    backgroundColor: '#F8FAFC',
    borderColor: '#CBD5E1',
  },
  withdrawChipText: {
    color: '#64748B',
  },
});
