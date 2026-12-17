import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  TextInput,
  Alert,
  Platform,
  Image,
  Modal,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import {
  getCycleSummary,
  getOverallBalance,
  getTransactions,
  deleteTransaction,
  getTotalTransactionCount,
} from '../database/db';
import { calculateCycle, formatCurrency, formatDateDisplay } from '../utils/dateCycle';
import { Transaction, TransactionType } from '../types';
import { GUEST_MAX_TRANSACTIONS } from '../utils/guestLimits';
import { CycleCalendarModal } from '../components/CycleCalendarModal';

export const HomeScreen: React.FC = () => {
  const {
    dataVersion,
    notifyDataChanged,
    settings,
    setActiveTab,
    startEditTransaction,
    startDuplicateTransaction,
    startAddForDate,
    authUser,
    logout,
  } = useApp();

  const totalTxCount = useMemo(() => {
    if (!authUser?.isGuest) return 0;
    return getTotalTransactionCount();
  }, [authUser?.isGuest, dataVersion]);

  const [offsetMonths, setOffsetMonths] = useState<number>(0);
  const [filterType, setFilterType] = useState<TransactionType | 'all'>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [isBalanceHidden, setIsBalanceHidden] = useState<boolean>(false);
  const [calendarVisible, setCalendarVisible] = useState<boolean>(false);
  const [locketPreviewTx, setLocketPreviewTx] = useState<Transaction | null>(null);

  // Tính chu kỳ hiện tại đang chọn
  const cycle = useMemo(() => {
    return calculateCycle(settings.cycle_start_day, offsetMonths);
  }, [settings.cycle_start_day, offsetMonths]);

  // Lấy dữ liệu
  const [overallBalance, setOverallBalance] = useState({
    initialBalance: 0,
    totalIncomeAllTime: 0,
    totalExpenseAllTime: 0,
    currentBalance: 0,
  });

  const [cycleSummary, setCycleSummary] = useState({
    totalIncome: 0,
    totalExpense: 0,
    netSavings: 0,
  });

  const [transactions, setTransactions] = useState<Transaction[]>([]);

  const loadData = useCallback(() => {
    try {
      const balance = getOverallBalance();
      setOverallBalance(balance);

      const summary = getCycleSummary(cycle.startISO, cycle.endISO);
      setCycleSummary(summary);

      const txList = getTransactions({
        startDate: cycle.startISO,
        endDate: cycle.endISO,
        type: filterType === 'all' ? undefined : filterType,
        searchQuery: searchQuery,
      });
      setTransactions(txList);
    } catch (e) {
      console.error('Lỗi tải dữ liệu HomeScreen:', e);
    }
  }, [cycle.startISO, cycle.endISO, filterType, searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData, dataVersion]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
    setRefreshing(false);
  };

  const handleDelete = (id: number, note?: string) => {
    const confirmMsg = `Bạn có chắc chắn muốn xóa giao dịch ${note ? `"${note}"` : 'này'} không?`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(confirmMsg)) {
        try {
          deleteTransaction(id);
          notifyDataChanged();
        } catch {
          window.alert('Không thể xóa giao dịch.');
        }
      }
      return;
    }

    Alert.alert('Xóa giao dịch', confirmMsg, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa',
        style: 'destructive',
        onPress: () => {
          try {
            deleteTransaction(id);
            notifyDataChanged();
          } catch (e) {
            Alert.alert('Lỗi', 'Không thể xóa giao dịch.');
          }
        },
      },
    ]);
  };

  // Danh sách danh mục xuất hiện trong chu kỳ để lọc nhanh
  const availableCategories = useMemo(() => {
    const map = new Map<number, { id: number; name: string; color: string }>();
    for (const tx of transactions) {
      if (!map.has(tx.category_id)) {
        map.set(tx.category_id, {
          id: tx.category_id,
          name: tx.category_name || (tx.type === 'income' ? 'Thu nhập' : 'Chi tiêu'),
          color: tx.category_color || '#64748B',
        });
      }
    }
    return Array.from(map.values());
  }, [transactions]);

  // Danh sách giao dịch sau khi lọc theo danh mục
  const displayedTransactions = useMemo(() => {
    if (selectedCategoryId === 'all') return transactions;
    return transactions.filter((tx) => tx.category_id === selectedCategoryId);
  }, [transactions, selectedCategoryId]);

  // Các giao dịch có ảnh kiểu Locket trong kỳ
  const locketPhotoTransactions = useMemo(
    () => displayedTransactions.filter((tx) => !!tx.photo_uri),
    [displayedTransactions]
  );

  // Tính phần trăm & dự báo hạn mức chi tiêu chu kỳ
  const monthlyBudget = settings.monthly_budget ?? 0;
  const hasBudget = monthlyBudget > 0;

  const budgetStats = useMemo(() => {
    if (!hasBudget) {
      const percent =
        cycleSummary.totalIncome <= 0
          ? cycleSummary.totalExpense > 0
            ? 100
            : 0
          : Math.min(100, Math.round((cycleSummary.totalExpense / cycleSummary.totalIncome) * 100));
      return {
        percent,
        rawPercent: percent,
        remaining: 0,
        isOver: cycleSummary.totalExpense > cycleSummary.totalIncome && cycleSummary.totalIncome > 0,
        daysRemaining: 0,
        dailySafeSpend: 0,
      };
    }

    const rawPercent = Math.round((cycleSummary.totalExpense / monthlyBudget) * 100);
    const percent = Math.min(100, rawPercent);
    const remaining = monthlyBudget - cycleSummary.totalExpense;
    const isOver = remaining < 0;

    const nowMs = Date.now();
    const daysRemaining = cycle.isCurrentCycle
      ? Math.max(1, Math.ceil((cycle.endDate.getTime() - nowMs) / (1000 * 60 * 60 * 24)))
      : 0;
    const dailySafeSpend =
      !isOver && cycle.isCurrentCycle && daysRemaining > 0
        ? Math.floor(remaining / daysRemaining)
        : 0;

    return {
      percent,
      rawPercent,
      remaining,
      isOver,
      daysRemaining,
      dailySafeSpend,
    };
  }, [hasBudget, monthlyBudget, cycleSummary.totalExpense, cycleSummary.totalIncome, cycle.isCurrentCycle, cycle.endDate]);

  // Màu sắc thanh tiến độ
  const progressColor = useMemo(() => {
    if (budgetStats.isOver || budgetStats.rawPercent >= 90) {
      return '#EF5350'; // Đỏ: vượt hoặc sắp chạm trần
    }
    if (budgetStats.rawPercent >= 70) return '#FFA726'; // Vàng cam
    return '#10B981'; // Xanh lá an toàn
  }, [budgetStats.isOver, budgetStats.rawPercent]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={Platform.OS === 'web'}
      refreshControl={
        Platform.OS !== 'web' ? (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#2E7D32']} />
        ) : undefined
      }
    >
      {/* BANNER CHẾ ĐỘ KHÁCH */}
      {authUser?.isGuest && (
        <View style={styles.guestBanner}>
          <View style={styles.guestBannerLeft}>
            <Ionicons name="lock-open-outline" size={17} color="#B45309" style={{ marginRight: 8 }} />
            <Text style={styles.guestBannerText}>
              Chế độ khách: <Text style={{ fontWeight: '800' }}>{totalTxCount}/{GUEST_MAX_TRANSACTIONS}</Text> giao dịch thử nghiệm
            </Text>
          </View>
          <TouchableOpacity
            style={styles.guestUpgradeBtn}
            onPress={logout}
            activeOpacity={0.8}
          >
            <Text style={styles.guestUpgradeBtnText}>Đăng ký</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* HEADER & TỔNG SỐ DƯ */}
      <View style={styles.headerCard}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.headerSubtitle}>Số dư hiện tại</Text>
            <View style={styles.balanceRow}>
              <Text style={styles.headerBalance}>
                {isBalanceHidden ? '•••••••• đ' : formatCurrency(overallBalance.currentBalance)}
              </Text>
              <TouchableOpacity
                onPress={() => setIsBalanceHidden(!isBalanceHidden)}
                style={styles.eyeButton}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={isBalanceHidden ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color="#E8F5E9"
                />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.brandBadge}>
            <Ionicons name="wallet" size={24} color="#FFFFFF" />
          </View>
        </View>

        <View style={styles.initialBalanceRow}>
          <Text style={styles.initialBalanceText}>
            Số dư ban đầu: {formatCurrency(overallBalance.initialBalance)}
          </Text>
        </View>
      </View>

      {/* BỘ CHỌN CHU KỲ THÁNG */}
      <View style={styles.cycleCard}>
        <View style={styles.cycleSelector}>
          <TouchableOpacity
            style={styles.cycleArrowBtn}
            onPress={() => setOffsetMonths((m) => m - 1)}
            activeOpacity={0.6}
          >
            <Ionicons name="chevron-back" size={22} color="#1E293B" />
            <Text style={styles.cycleArrowText}>Kỳ trước</Text>
          </TouchableOpacity>

          <View style={styles.cycleCenter}>
            <TouchableOpacity
              style={styles.cycleLabelBtn}
              onPress={() => setCalendarVisible(true)}
              activeOpacity={0.7}
            >
              <Ionicons name="calendar" size={15} color="#2563EB" style={{ marginRight: 5 }} />
              <Text style={styles.cycleDateLabel}>{cycle.label}</Text>
              <Ionicons name="chevron-down" size={14} color="#2563EB" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
            {cycle.isCurrentCycle ? (
              <View style={styles.activeCycleBadge}>
                <Text style={styles.activeCycleBadgeText}>Chu kỳ hiện tại</Text>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => setOffsetMonths(0)}
                style={styles.returnCurrentBtn}
                activeOpacity={0.7}
              >
                <Text style={styles.returnCurrentBtnText}>Về kỳ hiện tại</Text>
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.cycleArrowBtn}
            onPress={() => setOffsetMonths((m) => m + 1)}
            activeOpacity={0.6}
          >
            <Text style={styles.cycleArrowText}>Kỳ sau</Text>
            <Ionicons name="chevron-forward" size={22} color="#1E293B" />
          </TouchableOpacity>
        </View>

        {/* THẺ TỔNG KẾT CHU KỲ */}
        <View style={styles.summaryStatsRow}>
          <View style={[styles.statBox, { borderLeftColor: '#10B981' }]}>
            <View style={styles.statHeader}>
              <Ionicons name="arrow-down-circle" size={16} color="#10B981" />
              <Text style={styles.statTitle}>Tổng Thu</Text>
            </View>
            <Text style={[styles.statValue, { color: '#047857' }]}>
              {formatCurrency(cycleSummary.totalIncome)}
            </Text>
          </View>

          <View style={[styles.statBox, { borderLeftColor: '#EF4444' }]}>
            <View style={styles.statHeader}>
              <Ionicons name="arrow-up-circle" size={16} color="#EF4444" />
              <Text style={styles.statTitle}>Tổng Chi</Text>
            </View>
            <Text style={[styles.statValue, { color: '#B91C1C' }]}>
              {formatCurrency(cycleSummary.totalExpense)}
            </Text>
          </View>
        </View>

        {/* CHÊNH LỆCH & THANH TIẾN ĐỘ */}
        <View style={styles.balanceDiffContainer}>
          <View style={styles.diffRow}>
            <Text style={styles.diffTitle}>Chênh lệch (Thu - Chi):</Text>
            <Text
              style={[
                styles.diffValue,
                { color: cycleSummary.netSavings >= 0 ? '#10B981' : '#EF4444' },
              ]}
            >
              {cycleSummary.netSavings > 0 ? '+' : ''}
              {formatCurrency(cycleSummary.netSavings)}
            </Text>
          </View>

          {/* PROGRESS BAR & HẠN MỨC CHI TIÊU */}
          <View style={styles.progressBarWrapper}>
            <View style={styles.progressLabelRow}>
              <Text style={styles.progressHint}>
                {hasBudget
                  ? `Hạn mức kỳ: ${formatCurrency(monthlyBudget)}`
                  : cycleSummary.totalIncome > 0
                  ? `Đã chi ${budgetStats.percent}% thu nhập kỳ này`
                  : cycleSummary.totalExpense > 0
                  ? 'Chi tiêu khi chưa có thu trong kỳ'
                  : 'Chưa có khoản thu/chi'}
              </Text>
              <Text style={[styles.progressPercentText, { color: progressColor }]}>
                {budgetStats.rawPercent}%
              </Text>
            </View>
            <View style={styles.progressBarTrack}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${budgetStats.percent}%`, backgroundColor: progressColor },
                ]}
              />
            </View>

            {hasBudget ? (
              <View
                style={[
                  styles.budgetInsightBox,
                  budgetStats.isOver ? styles.budgetInsightOver : styles.budgetInsightSafe,
                ]}
              >
                <Ionicons
                  name={budgetStats.isOver ? 'warning-outline' : 'shield-checkmark-outline'}
                  size={15}
                  color={budgetStats.isOver ? '#DC2626' : '#047857'}
                  style={{ marginRight: 6 }}
                />
                <Text
                  style={[
                    styles.budgetInsightText,
                    { color: budgetStats.isOver ? '#B91C1C' : '#065F46' },
                  ]}
                >
                  {budgetStats.isOver
                    ? `Đã vượt hạn mức ${formatCurrency(Math.abs(budgetStats.remaining))}`
                    : cycle.isCurrentCycle
                    ? `Còn ${formatCurrency(budgetStats.remaining)} • An toàn ~${formatCurrency(budgetStats.dailySafeSpend)}/ngày (${budgetStats.daysRemaining} ngày)`
                    : `Còn dư ${formatCurrency(budgetStats.remaining)} so với hạn mức`}
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.setBudgetHintBtn}
                onPress={() => setActiveTab('settings')}
                activeOpacity={0.7}
              >
                <Ionicons name="speedometer-outline" size={13} color="#2563EB" style={{ marginRight: 4 }} />
                <Text style={styles.setBudgetHintText}>
                  Đặt hạn mức chi tiêu kỳ để theo dõi mức chi an toàn mỗi ngày
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* DANH SÁCH GIAO DỊCH */}
      <View style={styles.listSection}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Giao dịch trong kỳ</Text>
          <Text style={styles.transactionCountBadge}>{displayedTransactions.length} giao dịch</Text>
        </View>

        {/* Ô TÌM KIẾM */}
        <View style={styles.searchBar}>
          <Ionicons name="search" size={18} color="#94A3B8" style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Tìm theo ghi chú hoặc danh mục..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          )}
        </View>

        {/* FILTER TABS */}
        <View style={styles.filterRow}>
          <TouchableOpacity
            style={[styles.filterChip, filterType === 'all' && styles.filterChipActive]}
            onPress={() => {
              setFilterType('all');
              setSelectedCategoryId('all');
            }}
          >
            <Text
              style={[styles.filterChipText, filterType === 'all' && styles.filterChipTextActive]}
            >
              Tất cả
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterChip, filterType === 'expense' && styles.filterChipActive]}
            onPress={() => {
              setFilterType('expense');
              setSelectedCategoryId('all');
            }}
          >
            <Text
              style={[
                styles.filterChipText,
                filterType === 'expense' && styles.filterChipTextActive,
              ]}
            >
              Khoản Chi
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.filterChip, filterType === 'income' && styles.filterChipActive]}
            onPress={() => {
              setFilterType('income');
              setSelectedCategoryId('all');
            }}
          >
            <Text
              style={[
                styles.filterChipText,
                filterType === 'income' && styles.filterChipTextActive,
              ]}
            >
              Khoản Thu
            </Text>
          </TouchableOpacity>
        </View>

        {/* LỌC NHANH THEO DANH MỤC */}
        {availableCategories.length > 1 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.catFilterScroll}
            contentContainerStyle={styles.catFilterContainer}
          >
            <TouchableOpacity
              style={[
                styles.catFilterPill,
                selectedCategoryId === 'all' && styles.catFilterPillActive,
              ]}
              onPress={() => setSelectedCategoryId('all')}
            >
              <Text
                style={[
                  styles.catFilterText,
                  selectedCategoryId === 'all' && styles.catFilterTextActive,
                ]}
              >
                Mọi danh mục
              </Text>
            </TouchableOpacity>
            {availableCategories.map((cat) => {
              const isSelected = selectedCategoryId === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  style={[
                    styles.catFilterPill,
                    isSelected && { backgroundColor: cat.color, borderColor: cat.color },
                  ]}
                  onPress={() => setSelectedCategoryId(isSelected ? 'all' : cat.id)}
                >
                  <View style={[styles.catDot, { backgroundColor: isSelected ? '#FFFFFF' : cat.color }]} />
                  <Text style={[styles.catFilterText, isSelected && styles.catFilterTextActive]}>
                    {cat.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

        {/* DẢI ẢNH KHOẢNH KHẮC KIỂU LOCKET */}
        {locketPhotoTransactions.length > 0 && (
          <View style={styles.locketStripSection}>
            <View style={styles.locketStripHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                <Ionicons name="camera" size={14} color="#2563EB" style={{ marginRight: 5 }} />
                <Text style={styles.locketStripTitle}>Khoảnh khắc chi tiêu ({locketPhotoTransactions.length})</Text>
              </View>
              <TouchableOpacity onPress={() => setActiveTab('locket')} activeOpacity={0.7}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>+ Chụp thêm</Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.locketStripScroll}
            >
              {locketPhotoTransactions.map((item) => {
                const isIncome = item.type === 'income';
                return (
                  <TouchableOpacity
                    key={`locket-${item.id}`}
                    style={styles.locketMiniCard}
                    onPress={() => setLocketPreviewTx(item)}
                    activeOpacity={0.85}
                  >
                    <Image
                      source={{ uri: item.photo_uri }}
                      style={styles.locketMiniImage}
                      resizeMode="cover"
                    />
                    <View style={styles.locketMiniOverlay}>
                      <Text style={styles.locketMiniAmount} numberOfLines={1}>
                        {isIncome ? '+' : '-'}
                        {formatCurrency(item.amount)}
                      </Text>
                      {!!item.note && (
                        <Text style={styles.locketMiniNote} numberOfLines={1}>
                          {item.note}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* DANH SÁCH ITEM */}
        {displayedTransactions.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="receipt-outline" size={54} color="#CBD5E1" />
            <Text style={styles.emptyStateTitle}>Chưa có giao dịch nào</Text>
            <Text style={styles.emptyStateSub}>
              {searchQuery
                ? 'Không tìm thấy giao dịch phù hợp với từ khóa.'
                : 'Bấm nút ghi chép bên dưới để thêm khoản thu hoặc chi tiêu mới.'}
            </Text>
            {!searchQuery && (
              <TouchableOpacity
                style={styles.emptyAddBtn}
                onPress={() => setActiveTab('add')}
                activeOpacity={0.8}
              >
                <Ionicons name="add" size={18} color="#FFFFFF" style={{ marginRight: 4 }} />
                <Text style={styles.emptyAddBtnText}>Thêm giao dịch ngay</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <View style={styles.transactionList}>
            {displayedTransactions.map((item) => {
              const isIncome = item.type === 'income';
              const iconName = (item.category_icon || 'pricetag') as any;
              const catColor = item.category_color || (isIncome ? '#10B981' : '#EF4444');

              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.transactionItem}
                  onPress={() => startEditTransaction(item)}
                  activeOpacity={0.7}
                >
                  {item.photo_uri ? (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        setLocketPreviewTx(item);
                      }}
                      activeOpacity={0.8}
                      style={styles.txPhotoThumbWrap}
                    >
                      <Image
                        source={{ uri: item.photo_uri }}
                        style={styles.txPhotoThumb}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  ) : (
                    <View style={[styles.categoryIconCircle, { backgroundColor: catColor }]}>
                      <Ionicons name={iconName} size={20} color="#FFFFFF" />
                    </View>
                  )}

                  <View style={styles.txDetails}>
                    <View style={styles.txCategoryTitleRow}>
                      <Text style={styles.txCategoryName} numberOfLines={1}>
                        {item.category_name || (isIncome ? 'Thu nhập' : 'Chi tiêu')}
                      </Text>
                      <Ionicons name="pencil" size={12} color="#94A3B8" style={{ marginLeft: 6 }} />
                    </View>
                    {!!item.note && (
                      <Text style={styles.txNote} numberOfLines={1}>
                        {item.note}
                      </Text>
                    )}
                    <Text style={styles.txDate}>{formatDateDisplay(item.transaction_date)}</Text>
                  </View>

                  <View style={styles.txRightCol}>
                    <Text
                      style={[
                        styles.txAmount,
                        { color: isIncome ? '#059669' : '#DC2626' },
                      ]}
                    >
                      {isIncome ? '+' : '-'}
                      {formatCurrency(item.amount)}
                    </Text>

                    <View style={styles.txActionRow}>
                      <TouchableOpacity
                        style={styles.txActionBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          startDuplicateTransaction(item);
                        }}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
                      >
                        <Ionicons name="copy-outline" size={17} color="#64748B" />
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.txActionBtn}
                        onPress={(e) => {
                          e.stopPropagation();
                          handleDelete(item.id, item.note || item.category_name);
                        }}
                        hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
                      >
                        <Ionicons name="trash-outline" size={18} color="#94A3B8" />
                      </TouchableOpacity>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {/* MODAL XEM LỊCH ĐẦY ĐỦ */}
      <CycleCalendarModal
        visible={calendarVisible}
        onClose={() => setCalendarVisible(false)}
        initialDate={cycle.isCurrentCycle ? new Date() : cycle.startDate}
        dataVersion={dataVersion}
        onAddForDate={startAddForDate}
      />

      {/* MODAL XEM ẢNH LOCKET PHÓNG TO */}
      <Modal
        visible={!!locketPreviewTx}
        transparent
        animationType="fade"
        onRequestClose={() => setLocketPreviewTx(null)}
      >
        <TouchableOpacity
          style={styles.locketModalBackdrop}
          activeOpacity={1}
          onPress={() => setLocketPreviewTx(null)}
        >
          {locketPreviewTx && (
            <View style={styles.locketModalCard}>
              <Image
                source={{ uri: locketPreviewTx.photo_uri }}
                style={styles.locketModalImage}
                resizeMode="cover"
              />
              <TouchableOpacity
                style={styles.locketModalCloseBtn}
                onPress={() => setLocketPreviewTx(null)}
              >
                <Ionicons name="close" size={20} color="#FFFFFF" />
              </TouchableOpacity>
              <View style={styles.locketModalPill}>
                <Text style={styles.locketModalAmount}>
                  {locketPreviewTx.type === 'income' ? '+' : '-'}
                  {formatCurrency(locketPreviewTx.amount)}
                </Text>
                <Text style={styles.locketModalMeta}>
                  {locketPreviewTx.category_name || 'Chi tiêu'}
                  {locketPreviewTx.note ? ` • ${locketPreviewTx.note}` : ''}
                </Text>
                <Text style={styles.locketModalDate}>
                  {formatDateDisplay(locketPreviewTx.transaction_date)}
                </Text>
              </View>
            </View>
          )}
        </TouchableOpacity>
      </Modal>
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
  headerCard: {
    backgroundColor: '#1E3A8A', // Xanh navy hiện đại sang trọng
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerSubtitle: {
    fontSize: 13,
    color: '#93C5FD',
    fontWeight: '500',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerBalance: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  eyeButton: {
    marginLeft: 10,
    padding: 4,
  },
  brandBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 14,
    padding: 10,
  },
  initialBalanceRow: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
  },
  initialBalanceText: {
    fontSize: 13,
    color: '#BFDBFE',
  },
  cycleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cycleSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  cycleArrowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  cycleArrowText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  cycleCenter: {
    alignItems: 'center',
  },
  cycleLabelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cycleDateLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  activeCycleBadge: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  activeCycleBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
  },
  returnCurrentBtn: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  returnCurrentBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2563EB',
  },
  summaryStatsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 14,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderLeftWidth: 4,
  },
  statHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 6,
  },
  statTitle: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
  },
  statValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  balanceDiffContainer: {
    marginTop: 14,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
  },
  diffRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  diffTitle: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
  },
  diffValue: {
    fontSize: 15,
    fontWeight: '700',
  },
  progressBarWrapper: {
    marginTop: 2,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressHint: {
    fontSize: 11,
    color: '#64748B',
  },
  progressPercentText: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  listSection: {
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  transactionCountBadge: {
    fontSize: 12,
    color: '#64748B',
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    padding: 0,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  filterChipActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  filterChipText: {
    fontSize: 13,
    color: '#475569',
    fontWeight: '500',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  emptyState: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 8,
  },
  emptyStateTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
    marginTop: 12,
    marginBottom: 4,
  },
  emptyStateSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyAddBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  transactionList: {
    gap: 10,
  },
  transactionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  categoryIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  txDetails: {
    flex: 1,
    justifyContent: 'center',
  },
  txCategoryTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  txCategoryName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 2,
  },
  txNote: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 2,
  },
  txDate: {
    fontSize: 11,
    color: '#94A3B8',
  },
  txRightCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: 8,
  },
  txAmount: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 6,
  },
  txDeleteBtn: {
    padding: 2,
  },
  txActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  txActionBtn: {
    padding: 2,
  },
  budgetInsightBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  budgetInsightSafe: {
    backgroundColor: '#ECFDF5',
  },
  budgetInsightOver: {
    backgroundColor: '#FEF2F2',
  },
  budgetInsightText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  setBudgetHintBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  setBudgetHintText: {
    fontSize: 11,
    color: '#2563EB',
    fontWeight: '500',
  },
  catFilterScroll: {
    marginBottom: 12,
  },
  catFilterContainer: {
    gap: 8,
    paddingRight: 8,
  },
  catFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  catFilterPillActive: {
    backgroundColor: '#1E293B',
    borderColor: '#1E293B',
  },
  catDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginRight: 6,
  },
  catFilterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  catFilterTextActive: {
    color: '#FFFFFF',
  },
  guestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  guestBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  guestBannerText: {
    fontSize: 12,
    color: '#92400E',
    fontWeight: '600',
    flex: 1,
  },
  guestUpgradeBtn: {
    backgroundColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  guestUpgradeBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  cycleLabelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  locketStripSection: {
    marginBottom: 14,
  },
  locketStripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  locketStripTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  locketStripScroll: {
    gap: 10,
    paddingRight: 8,
  },
  locketMiniCard: {
    width: 112,
    height: 112,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  locketMiniImage: {
    width: '100%',
    height: '100%',
  },
  locketMiniOverlay: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    right: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 4,
    alignItems: 'center',
  },
  locketMiniAmount: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  locketMiniNote: {
    color: '#CBD5E1',
    fontSize: 9,
    fontWeight: '500',
  },
  txPhotoThumbWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    overflow: 'hidden',
    marginRight: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  txPhotoThumb: {
    width: '100%',
    height: '100%',
  },
  locketModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  locketModalCard: {
    width: '100%',
    maxWidth: 340,
    aspectRatio: 1,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  locketModalImage: {
    width: '100%',
    height: '100%',
  },
  locketModalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  locketModalPill: {
    position: 'absolute',
    bottom: 14,
    left: 14,
    right: 14,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: 'center',
  },
  locketModalAmount: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  locketModalMeta: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  locketModalDate: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 2,
  },
});
