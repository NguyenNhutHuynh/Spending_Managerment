import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getTransactionsByRange } from '../database/db';
import { Transaction } from '../types';
import { formatCurrency, formatLocalDateOnly, formatLocalISODateTime } from '../utils/dateCycle';

interface CycleCalendarModalProps {
  visible: boolean;
  onClose: () => void;
  initialDate: Date;
  dataVersion: number;
  onAddForDate?: (dateStr: string) => void;
}

const WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

/**
 * Định dạng số tiền đầy đủ có dấu chấm ngăn cách (không rút gọn k/tr)
 */
function formatFullCellMoney(amount: number): string {
  if (isNaN(amount)) return '0';
  return Math.round(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export const CycleCalendarModal: React.FC<CycleCalendarModalProps> = ({
  visible,
  onClose,
  initialDate,
  dataVersion,
  onAddForDate,
}) => {
  const [viewYear, setViewYear] = useState<number>(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(initialDate.getMonth());
  const [selectedDay, setSelectedDay] = useState<number>(initialDate.getDate());
  const [monthTransactions, setMonthTransactions] = useState<Transaction[]>([]);

  // Đồng bộ tháng khi mở modal
  useEffect(() => {
    if (visible) {
      setViewYear(initialDate.getFullYear());
      setViewMonth(initialDate.getMonth());
      setSelectedDay(initialDate.getDate());
    }
  }, [visible, initialDate]);

  // Tải toàn bộ giao dịch trong tháng đang xem
  useEffect(() => {
    if (!visible) return;
    const start = new Date(viewYear, viewMonth, 1, 0, 0, 0, 0);
    const end = new Date(viewYear, viewMonth + 1, 0, 23, 59, 59, 999);
    try {
      const list = getTransactionsByRange(
        formatLocalISODateTime(start),
        formatLocalISODateTime(end)
      );
      setMonthTransactions(list);
    } catch (e) {
      console.error('Lỗi tải dữ liệu lịch:', e);
    }
  }, [visible, viewYear, viewMonth, dataVersion]);

  // Gom nhóm Thu/Chi và danh sách giao dịch theo từng ngày (1..31)
  const dailyMap = useMemo(() => {
    const map = new Map<
      number,
      { income: number; expense: number; items: Transaction[] }
    >();

    for (const tx of monthTransactions) {
      const d = new Date(tx.transaction_date.replace(' ', 'T'));
      if (isNaN(d.getTime())) continue;
      const dayNum = d.getDate();

      const existing = map.get(dayNum) || { income: 0, expense: 0, items: [] };
      if (tx.type === 'income') {
        existing.income += tx.amount;
      } else {
        existing.expense += tx.amount;
      }
      existing.items.push(tx);
      map.set(dayNum, existing);
    }

    return map;
  }, [monthTransactions]);

  // Tính toán các ô lịch (bắt đầu từ Thứ 2)
  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // JS getDay(): 0 = CN, 1 = T2 ... 6 = T7 -> chuyển sang 0 = T2 ... 6 = CN
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;

    const cells: (number | null)[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day++) {
      cells.push(day);
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of monthTransactions) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense };
  }, [monthTransactions]);

  const todayStr = formatLocalDateOnly(new Date());
  const selectedDayData = dailyMap.get(selectedDay);

  const handleChangeMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    setSelectedDay(1);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          {/* HEADER MODAL */}
          <View style={styles.modalHeader}>
            <View style={styles.modalTitleRow}>
              <Ionicons name="calendar" size={20} color="#2563EB" style={{ marginRight: 8 }} />
              <Text style={styles.modalTitle}>Lịch Thu / Chi chi tiết</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7}>
              <Ionicons name="close" size={22} color="#475569" />
            </TouchableOpacity>
          </View>

          {/* BỘ CHỌN THÁNG */}
          <View style={styles.monthNavRow}>
            <TouchableOpacity
              style={styles.monthNavBtn}
              onPress={() => handleChangeMonth(-1)}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-back" size={20} color="#1E293B" />
            </TouchableOpacity>

            <Text style={styles.monthNavLabel}>
              Tháng {String(viewMonth + 1).padStart(2, '0')} / {viewYear}
            </Text>

            <TouchableOpacity
              style={styles.monthNavBtn}
              onPress={() => handleChangeMonth(1)}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-forward" size={20} color="#1E293B" />
            </TouchableOpacity>
          </View>

          {/* CHÚ THÍCH MÀU & TỔNG THÁNG */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#059669' }]} />
              <Text style={[styles.legendText, { color: '#059669' }]}>
                Thu: +{formatCurrency(monthTotals.income)}
              </Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: '#DC2626' }]} />
              <Text style={[styles.legendText, { color: '#DC2626' }]}>
                Chi: -{formatCurrency(monthTotals.expense)}
              </Text>
            </View>
          </View>

          <ScrollView
            style={styles.modalScroll}
            showsVerticalScrollIndicator={Platform.OS === 'web'}
          >
            {/* HÀNG THỨ TRONG TUẦN */}
            <View style={styles.weekdayRow}>
              {WEEKDAYS.map((wd, idx) => (
                <View key={wd} style={styles.weekdayCell}>
                  <Text
                    style={[
                      styles.weekdayText,
                      idx === 6 && { color: '#EF4444' },
                    ]}
                  >
                    {wd}
                  </Text>
                </View>
              ))}
            </View>

            {/* LƯỚI CÁC NGÀY TRONG THÁNG */}
            <View style={styles.gridContainer}>
              {calendarCells.map((day, index) => {
                if (day === null) {
                  return <View key={`empty-${index}`} style={styles.dayCellEmpty} />;
                }

                const cellDateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
                  day
                ).padStart(2, '0')}`;
                const isToday = cellDateStr === todayStr;
                const isSelected = day === selectedDay;
                const summary = dailyMap.get(day);

                return (
                  <TouchableOpacity
                    key={`day-${day}`}
                    style={[
                      styles.dayCell,
                      isToday && styles.dayCellToday,
                      isSelected && styles.dayCellSelected,
                    ]}
                    onPress={() => setSelectedDay(day)}
                    activeOpacity={0.75}
                  >
                    <Text
                      style={[
                        styles.dayNumber,
                        isToday && styles.dayNumberToday,
                        isSelected && styles.dayNumberSelected,
                      ]}
                    >
                      {day}
                    </Text>

                    <View style={styles.dayAmountsWrap}>
                      {summary && summary.income > 0 && (
                        <Text
                          style={styles.dayIncomeText}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.65}
                        >
                          +{formatFullCellMoney(summary.income)}
                        </Text>
                      )}
                      {summary && summary.expense > 0 && (
                        <Text
                          style={styles.dayExpenseText}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.65}
                        >
                          -{formatFullCellMoney(summary.expense)}
                        </Text>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* CHI TIẾT GIAO DỊCH CỦA NGÀY ĐANG CHỌN */}
            <View style={styles.selectedDaySection}>
              <View style={styles.selectedDayHeaderRow}>
                <Text style={styles.selectedDayTitle}>
                  Ngày {String(selectedDay).padStart(2, '0')}/
                  {String(viewMonth + 1).padStart(2, '0')}/{viewYear}
                </Text>

                {onAddForDate && (
                  <TouchableOpacity
                    style={styles.addDayTxBtn}
                    onPress={() => {
                      const dateStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
                        selectedDay
                      ).padStart(2, '0')}`;
                      onClose();
                      onAddForDate(dateStr);
                    }}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="add-circle" size={16} color="#FFFFFF" style={{ marginRight: 5 }} />
                    <Text style={styles.addDayTxBtnText}>Nhập thu/chi</Text>
                  </TouchableOpacity>
                )}
              </View>

              {!selectedDayData || selectedDayData.items.length === 0 ? (
                <View style={styles.emptyDayBox}>
                  <Text style={styles.emptyDayText}>
                    Không có giao dịch phát sinh trong ngày này.
                  </Text>
                </View>
              ) : (
                <View style={styles.dayTxList}>
                  {selectedDayData.items.map((tx) => {
                    const isIncome = tx.type === 'income';
                    return (
                      <View key={tx.id} style={styles.dayTxRow}>
                        <View
                          style={[
                            styles.dayTxIcon,
                            { backgroundColor: tx.category_color || (isIncome ? '#10B981' : '#EF4444') },
                          ]}
                        >
                          <Ionicons
                            name={(tx.category_icon || 'pricetag') as any}
                            size={16}
                            color="#FFFFFF"
                          />
                        </View>
                        <View style={styles.dayTxInfo}>
                          <Text style={styles.dayTxCat} numberOfLines={1}>
                            {tx.category_name || (isIncome ? 'Khoản Thu' : 'Khoản Chi')}
                          </Text>
                          {!!tx.note && (
                            <Text style={styles.dayTxNote} numberOfLines={1}>
                              {tx.note}
                            </Text>
                          )}
                        </View>
                        <Text
                          style={[
                            styles.dayTxAmount,
                            { color: isIncome ? '#059669' : '#DC2626' },
                          ]}
                        >
                          {isIncome ? '+' : '-'}
                          {formatCurrency(tx.amount)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalSheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 16,
    paddingHorizontal: 14,
    paddingBottom: Platform.OS === 'ios' ? 28 : 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  monthNavBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
  },
  monthNavLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 12,
    fontWeight: '700',
  },
  modalScroll: {
    flexGrow: 0,
  },
  weekdayRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  weekdayCell: {
    width: '14.2857%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  weekdayText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellEmpty: {
    width: '14.2857%',
    height: 64,
  },
  dayCell: {
    width: '14.2857%',
    height: 64,
    borderWidth: 0.5,
    borderColor: '#E2E8F0',
    paddingVertical: 3,
    paddingHorizontal: 2,
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
  },
  dayCellToday: {
    backgroundColor: '#F0F9FF',
    borderColor: '#93C5FD',
  },
  dayCellSelected: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#2563EB',
  },
  dayNumber: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  dayNumberToday: {
    color: '#2563EB',
  },
  dayNumberSelected: {
    color: '#1D4ED8',
    fontWeight: '800',
  },
  dayAmountsWrap: {
    alignItems: 'flex-end',
    gap: 1,
  },
  dayIncomeText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#059669',
  },
  dayExpenseText: {
    fontSize: 8.5,
    fontWeight: '700',
    color: '#DC2626',
  },
  selectedDaySection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingBottom: 8,
  },
  selectedDayHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  selectedDayTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  addDayTxBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  addDayTxBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  emptyDayBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
  },
  emptyDayText: {
    fontSize: 12,
    color: '#64748B',
  },
  dayTxList: {
    gap: 8,
  },
  dayTxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
  },
  dayTxIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  dayTxInfo: {
    flex: 1,
  },
  dayTxCat: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  dayTxNote: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  dayTxAmount: {
    fontSize: 13,
    fontWeight: '700',
    marginLeft: 8,
  },
});
