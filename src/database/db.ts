import { Platform } from 'react-native';
import type * as SQLite from 'expo-sqlite';
import {
  AuthUser,
  Category,
  CategoryBreakdown,
  CycleTrendItem,
  SavedBankAccount,
  SavingsGoal,
  Setting,
  Transaction,
  TransactionType,
} from '../types';
import { calculateCycle } from '../utils/dateCycle';
import * as storageAdapter from './storageAdapter';

const DB_NAME = 'spending_management.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export function getDb(): SQLite.SQLiteDatabase {
  if (Platform.OS === 'web') {
    throw new Error('SQLite không khả dụng trên Web. Hãy sử dụng storageAdapter.');
  }
  if (!dbInstance) {
    const SQLiteModule = require('expo-sqlite');
    dbInstance = SQLiteModule.openDatabaseSync(DB_NAME);
  }
  return dbInstance!;
}

/**
 * Khởi tạo Database và nạp dữ liệu ban đầu nếu chưa có
 */
export function initDatabase(): void {
  if (Platform.OS === 'web') {
    storageAdapter.initWebStorage();
    return;
  }

  const db = getDb();

  // Bật FOREIGN KEY, ghi đồng bộ trực tiếp xuống file .db (tránh mất dữ liệu khi tắt app đột ngột)
  db.execSync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE; PRAGMA synchronous = FULL;');

  // Tạo các bảng (chỉ tạo nếu chưa tồn tại, không bao giờ xóa dữ liệu cũ)
  db.execSync(`
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      initial_balance REAL DEFAULT 0,
      cycle_start_day INTEGER DEFAULT 1 CHECK (cycle_start_day >= 1 AND cycle_start_day <= 28),
      reminder_enabled INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      icon TEXT NOT NULL,
      color TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
      amount REAL NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
      note TEXT,
      transaction_date TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      photo_uri TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      phone TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS auth_session (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      phone TEXT,
      name TEXT NOT NULL,
      logged_in_at TEXT NOT NULL,
      is_guest INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS savings_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      target_amount REAL NOT NULL,
      current_amount REAL DEFAULT 0,
      icon TEXT NOT NULL,
      color TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS saved_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_number TEXT NOT NULL UNIQUE,
      merchant_name TEXT NOT NULL,
      category_id INTEGER NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Migration an toàn cho cột reminder_enabled nếu database cũ chưa có
  try {
    db.execSync('ALTER TABLE settings ADD COLUMN reminder_enabled INTEGER DEFAULT 0;');
  } catch {
    // Cột đã tồn tại, bỏ qua
  }

  // Migration an toàn cho cột monthly_budget nếu database cũ chưa có
  try {
    db.execSync('ALTER TABLE settings ADD COLUMN monthly_budget REAL DEFAULT 0;');
  } catch {
    // Cột đã tồn tại, bỏ qua
  }

  // Migration an toàn cho cột photo_uri nếu database cũ chưa có
  try {
    db.execSync('ALTER TABLE transactions ADD COLUMN photo_uri TEXT;');
  } catch {
    // Cột đã tồn tại, bỏ qua
  }

  // Chỉ seed settings mặc định khi bảng settings thực sự trống (COUNT(*) === 0)
  const settingsCount = db.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM settings;'
  );
  if (!settingsCount || settingsCount.count === 0) {
    db.runSync(
      `INSERT OR IGNORE INTO settings (id, initial_balance, cycle_start_day, reminder_enabled, monthly_budget)
       VALUES (1, 0, 1, 0, 0);`
    );
  }

  // Kiểm tra và seed categories mặc định chỉ khi bảng trống (COUNT(*) === 0)
  const catCount = db.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM categories;'
  );

  if (!catCount || catCount.count === 0) {
    db.withTransactionSync(() => {
      // 4 Danh mục chi tiêu mặc định
      db.runSync(
        `INSERT INTO categories (name, type, icon, color) VALUES (?, ?, ?, ?)`,
        ['Ăn uống', 'expense', 'fast-food', '#FF7043']
      );
      db.runSync(
        `INSERT INTO categories (name, type, icon, color) VALUES (?, ?, ?, ?)`,
        ['Di chuyển', 'expense', 'car', '#42A5F5']
      );
      db.runSync(
        `INSERT INTO categories (name, type, icon, color) VALUES (?, ?, ?, ?)`,
        ['Mua sắm', 'expense', 'cart', '#AB47BC']
      );
      db.runSync(
        `INSERT INTO categories (name, type, icon, color) VALUES (?, ?, ?, ?)`,
        ['Hóa đơn', 'expense', 'receipt', '#FFA726']
      );

      // 2 Danh mục thu nhập mặc định
      db.runSync(
        `INSERT INTO categories (name, type, icon, color) VALUES (?, ?, ?, ?)`,
        ['Tiền lương', 'income', 'wallet', '#66BB6A']
      );
      db.runSync(
        `INSERT INTO categories (name, type, icon, color) VALUES (?, ?, ?, ?)`,
        ['Thưởng/Khác', 'income', 'gift', '#26A69A']
      );
    });
  }
}

// ==================== SETTINGS ====================

export function getSettings(): Setting {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebSettings();
  }
  const db = getDb();
  const setting = db.getFirstSync<Setting>('SELECT * FROM settings WHERE id = 1;');
  if (setting) {
    return {
      ...setting,
      reminder_enabled: setting.reminder_enabled ?? 0,
      monthly_budget: setting.monthly_budget ?? 0,
    };
  }
  return { id: 1, initial_balance: 0, cycle_start_day: 1, reminder_enabled: 0, monthly_budget: 0 };
}

export function updateSettings(
  initialBalance: number,
  cycleStartDay: number,
  monthlyBudget?: number
): void {
  if (Platform.OS === 'web') {
    storageAdapter.updateWebSettings(initialBalance, cycleStartDay, monthlyBudget);
    return;
  }
  const db = getDb();
  const validStartDay = Math.min(Math.max(1, Math.floor(cycleStartDay || 1)), 28);
  const current = getSettings();
  const validBudget =
    monthlyBudget !== undefined
      ? Math.max(0, Number(monthlyBudget) || 0)
      : current.monthly_budget ?? 0;
  db.runSync(
    `UPDATE settings SET initial_balance = ?, cycle_start_day = ?, monthly_budget = ? WHERE id = 1;`,
    [initialBalance, validStartDay, validBudget]
  );
}

export function updateReminderSetting(enabled: boolean): void {
  if (Platform.OS === 'web') {
    storageAdapter.updateWebReminderSetting(enabled);
    return;
  }
  const db = getDb();
  db.runSync(
    `UPDATE settings SET reminder_enabled = ? WHERE id = 1;`,
    [enabled ? 1 : 0]
  );
}

// ==================== CATEGORIES ====================

export function getCategories(type?: TransactionType): Category[] {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebCategories(type);
  }
  const db = getDb();
  if (type) {
    return db.getAllSync<Category>(
      'SELECT * FROM categories WHERE type = ? ORDER BY id ASC;',
      [type]
    );
  }
  return db.getAllSync<Category>('SELECT * FROM categories ORDER BY id ASC;');
}

export function addCategory(
  name: string,
  type: TransactionType,
  icon: string,
  color: string
): number {
  if (Platform.OS === 'web') {
    return storageAdapter.addWebCategory(name, type, icon, color);
  }
  const db = getDb();
  const result = db.runSync(
    `INSERT INTO categories (name, type, icon, color) VALUES (?, ?, ?, ?);`,
    [name.trim(), type, icon, color]
  );
  return Number(result.lastInsertRowId);
}

export function deleteCategory(id: number): boolean {
  if (Platform.OS === 'web') {
    return storageAdapter.deleteWebCategory(id);
  }
  const db = getDb();
  // Kiểm tra xem danh mục có giao dịch nào tham chiếu đến không
  const usage = db.getFirstSync<{ count: number }>(
    'SELECT COUNT(*) as count FROM transactions WHERE category_id = ?;',
    [id]
  );
  if (usage && usage.count > 0) {
    throw new Error('Không thể xóa danh mục đã có giao dịch phát sinh!');
  }
  db.runSync('DELETE FROM categories WHERE id = ?;', [id]);
  return true;
}

// ==================== TRANSACTIONS ====================

export interface GetTransactionsOptions {
  startDate?: string;
  endDate?: string;
  type?: TransactionType;
  searchQuery?: string;
}

export function getTransactions(options: GetTransactionsOptions = {}): Transaction[] {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebTransactions(options);
  }
  const db = getDb();
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (options.startDate) {
    conditions.push('t.transaction_date >= ?');
    params.push(options.startDate);
  }
  if (options.endDate) {
    conditions.push('t.transaction_date <= ?');
    params.push(options.endDate);
  }
  if (options.type) {
    conditions.push('t.type = ?');
    params.push(options.type);
  }
  if (options.searchQuery && options.searchQuery.trim().length > 0) {
    conditions.push('(t.note LIKE ? OR c.name LIKE ?)');
    const term = `%${options.searchQuery.trim()}%`;
    params.push(term, term);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const sql = `
    SELECT 
      t.id,
      t.category_id,
      t.amount,
      t.type,
      t.note,
      t.transaction_date,
      t.created_at,
      t.photo_uri,
      c.name as category_name,
      c.icon as category_icon,
      c.color as category_color
    FROM transactions t
    LEFT JOIN categories c ON t.category_id = c.id
    ${whereClause}
    ORDER BY t.transaction_date DESC, t.id DESC;
  `;

  return db.getAllSync<Transaction>(sql, params);
}

export function getTransactionsByRange(
  startISO: string,
  endISO: string,
  type?: TransactionType
): Transaction[] {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebTransactionsByRange(startISO, endISO, type);
  }
  return getTransactions({
    startDate: startISO,
    endDate: endISO,
    type,
  });
}

export function getTransactionById(id: number): Transaction | null {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebTransactionById(id);
  }
  const db = getDb();
  const sql = `
    SELECT 
      t.id,
      t.category_id,
      t.amount,
      t.type,
      t.note,
      t.transaction_date,
      t.created_at,
      t.photo_uri,
      c.name as category_name,
      c.icon as category_icon,
      c.color as category_color
    FROM transactions t
    LEFT JOIN categories c ON t.category_id = c.id
    WHERE t.id = ?;
  `;
  return db.getFirstSync<Transaction>(sql, [id]);
}

export function addTransaction(
  categoryId: number,
  amount: number,
  type: TransactionType,
  note: string,
  transactionDate: string,
  photoUri?: string
): number {
  if (Platform.OS === 'web') {
    return storageAdapter.addWebTransaction(categoryId, amount, type, note, transactionDate, photoUri);
  }
  const db = getDb();
  const result = db.runSync(
    `INSERT INTO transactions (category_id, amount, type, note, transaction_date, photo_uri)
     VALUES (?, ?, ?, ?, ?, ?);`,
    [categoryId, amount, type, note.trim(), transactionDate, photoUri || null]
  );
  return Number(result.lastInsertRowId);
}

export function updateTransaction(
  id: number,
  categoryId: number,
  amount: number,
  type: TransactionType,
  note: string,
  transactionDate: string,
  photoUri?: string
): void {
  if (Platform.OS === 'web') {
    storageAdapter.updateWebTransaction(id, categoryId, amount, type, note, transactionDate, photoUri);
    return;
  }
  const db = getDb();
  db.runSync(
    `UPDATE transactions 
     SET category_id = ?, amount = ?, type = ?, note = ?, transaction_date = ?, photo_uri = ?
     WHERE id = ?;`,
    [categoryId, amount, type, note.trim(), transactionDate, photoUri || null, id]
  );
}

export function deleteTransaction(id: number): void {
  if (Platform.OS === 'web') {
    storageAdapter.deleteWebTransaction(id);
    return;
  }
  const db = getDb();
  db.runSync('DELETE FROM transactions WHERE id = ?;', [id]);
}

// ==================== BALANCES & SUMMARIES ====================

/**
 * Tính số dư thực tế hiện tại = initial_balance + Tổng thu toàn thời gian - Tổng chi toàn thời gian
 */
export function getOverallBalance(): {
  initialBalance: number;
  totalIncomeAllTime: number;
  totalExpenseAllTime: number;
  currentBalance: number;
} {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebOverallBalance();
  }
  const db = getDb();
  const setting = getSettings();

  const incomeRow = db.getFirstSync<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE type = 'income';`
  );
  const expenseRow = db.getFirstSync<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) as total FROM transactions WHERE type = 'expense';`
  );

  const totalIncomeAllTime = incomeRow?.total || 0;
  const totalExpenseAllTime = expenseRow?.total || 0;
  const currentBalance = setting.initial_balance + totalIncomeAllTime - totalExpenseAllTime;

  return {
    initialBalance: setting.initial_balance,
    totalIncomeAllTime,
    totalExpenseAllTime,
    currentBalance,
  };
}

export function getAllTimeTotals(): {
  initialBalance: number;
  totalIncomeAllTime: number;
  totalExpenseAllTime: number;
  currentBalance: number;
} {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebAllTimeTotals();
  }
  return getOverallBalance();
}

/**
 * Tổng kết thu, chi trong khoảng thời gian cụ thể (chu kỳ)
 */
export function getCycleSummary(startISO: string, endISO: string): {
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
} {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebCycleSummary(startISO, endISO);
  }
  const db = getDb();
  const incomeRow = db.getFirstSync<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) as total 
     FROM transactions 
     WHERE type = 'income' AND transaction_date >= ? AND transaction_date <= ?;`,
    [startISO, endISO]
  );
  const expenseRow = db.getFirstSync<{ total: number }>(
    `SELECT COALESCE(SUM(amount), 0) as total 
     FROM transactions 
     WHERE type = 'expense' AND transaction_date >= ? AND transaction_date <= ?;`,
    [startISO, endISO]
  );

  const totalIncome = incomeRow?.total || 0;
  const totalExpense = expenseRow?.total || 0;
  const netSavings = totalIncome - totalExpense;

  return {
    totalIncome,
    totalExpense,
    netSavings,
  };
}

/**
 * Thống kê tỷ trọng theo danh mục trong khoảng thời gian chu kỳ
 */
export function getCategoryBreakdown(
  startISO: string,
  endISO: string,
  type: TransactionType
): CategoryBreakdown[] {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebCategoryBreakdown(startISO, endISO, type);
  }
  const db = getDb();
  const rows = db.getAllSync<{
    category_id: number;
    category_name: string;
    icon: string;
    color: string;
    total_amount: number;
    count: number;
  }>(
    `SELECT 
      t.category_id,
      COALESCE(c.name, 'Chưa phân loại') as category_name,
      COALESCE(c.icon, 'pricetag') as icon,
      COALESCE(c.color, '#64748B') as color,
      SUM(t.amount) as total_amount,
      COUNT(t.id) as count
     FROM transactions t
     LEFT JOIN categories c ON t.category_id = c.id
     WHERE t.type = ? AND t.transaction_date >= ? AND t.transaction_date <= ?
     GROUP BY t.category_id
     ORDER BY total_amount DESC;`,
    [type, startISO, endISO]
  );

  const grandTotal = rows.reduce((sum: number, r: { total_amount: number }) => sum + r.total_amount, 0);

  return rows.map((r: { category_id: number; category_name: string; icon: string; color: string; total_amount: number; count: number }) => ({
    ...r,
    percentage: grandTotal > 0 ? Math.round((r.total_amount / grandTotal) * 1000) / 10 : 0,
  }));
}

/**
 * Lấy tổng kết 6 chu kỳ tháng gần nhất (từ cũ đến mới)
 */
export function getLast6CyclesSummary(cycleStartDay: number): CycleTrendItem[] {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebLast6CyclesSummary(cycleStartDay);
  }
  const result: CycleTrendItem[] = [];
  for (let offset = -5; offset <= 0; offset++) {
    const cycle = calculateCycle(cycleStartDay, offset);
    const summary = getCycleSummary(cycle.startISO, cycle.endISO);
    const startD = cycle.startDate;
    const shortLabel = `T${startD.getMonth() + 1}`;
    result.push({
      label: cycle.label,
      shortLabel,
      totalIncome: summary.totalIncome,
      totalExpense: summary.totalExpense,
      startISO: cycle.startISO,
      endISO: cycle.endISO,
    });
  }
  return result;
}

// ==================== BACKUP & RESTORE (JSON) ====================

/**
 * Xuất toàn bộ dữ liệu (settings, categories, transactions) thành chuỗi JSON
 */
export function exportAllDataToJSON(): string {
  if (Platform.OS === 'web') {
    return storageAdapter.exportWebAllDataToJSON();
  }

  const db = getDb();
  const settings = getSettings();
  const categories = db.getAllSync<Category>('SELECT * FROM categories ORDER BY id ASC;');
  const transactions = db.getAllSync<Transaction>(
    'SELECT id, category_id, amount, type, note, transaction_date, created_at, photo_uri FROM transactions ORDER BY id ASC;'
  );

  const payload: storageAdapter.BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    categories,
    transactions,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Kiểm tra cấu trúc JSON hợp lệ và ghi đè toàn bộ dữ liệu vào Database
 */
export function importDataFromJSON(jsonString: string): {
  categoriesCount: number;
  transactionsCount: number;
} {
  if (Platform.OS === 'web') {
    return storageAdapter.importWebDataFromJSON(jsonString);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Tệp không phải định dạng JSON hợp lệ.');
  }

  const validData = storageAdapter.validateBackupPayload(parsed);
  const db = getDb();

  db.withTransactionSync(() => {
    db.execSync('DELETE FROM transactions;');
    db.execSync('DELETE FROM categories;');
    db.execSync('DELETE FROM settings;');

    db.runSync(
      `INSERT INTO settings (id, initial_balance, cycle_start_day, reminder_enabled, monthly_budget) VALUES (?, ?, ?, ?, ?);`,
      [
        1,
        validData.settings.initial_balance,
        validData.settings.cycle_start_day,
        validData.settings.reminder_enabled ?? 0,
        validData.settings.monthly_budget ?? 0,
      ]
    );

    for (const cat of validData.categories) {
      db.runSync(
        `INSERT INTO categories (id, name, type, icon, color) VALUES (?, ?, ?, ?, ?);`,
        [cat.id, cat.name, cat.type, cat.icon, cat.color]
      );
    }

    for (const tx of validData.transactions) {
      db.runSync(
        `INSERT INTO transactions (id, category_id, amount, type, note, transaction_date, created_at, photo_uri) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          tx.id,
          tx.category_id,
          tx.amount,
          tx.type,
          tx.note || '',
          tx.transaction_date,
          tx.created_at || new Date().toISOString(),
          tx.photo_uri || null,
        ]
      );
    }
  });

  return {
    categoriesCount: validData.categories.length,
    transactionsCount: validData.transactions.length,
  };
}

// ==================== AUTH (PHONE + OTP) ====================

export function getAuthSession(): AuthUser | null {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebAuthSession();
  }
  const db = getDb();
  const row = db.getFirstSync<{
    phone: string | null;
    name: string;
    logged_in_at: string;
    is_guest: number;
  }>('SELECT phone, name, logged_in_at, is_guest FROM auth_session WHERE id = 1;');

  if (!row) return null;
  return {
    phone: row.phone || '',
    name: row.name,
    loggedInAt: row.logged_in_at,
    isGuest: Boolean(row.is_guest),
  };
}

export function findUserByPhone(phone: string): { phone: string; name: string } | null {
  if (Platform.OS === 'web') {
    return storageAdapter.findWebUserByPhone(phone);
  }
  const db = getDb();
  const row = db.getFirstSync<{ phone: string; name: string }>(
    'SELECT phone, name FROM users WHERE phone = ?;',
    [phone]
  );
  return row || null;
}

export function registerWithPhone(phone: string, name: string): AuthUser {
  if (Platform.OS === 'web') {
    return storageAdapter.registerWebWithPhone(phone, name);
  }
  const db = getDb();
  const cleanName = name.trim() || 'Người dùng';
  const now = new Date().toISOString();

  db.withTransactionSync(() => {
    db.runSync(
      `INSERT INTO users (phone, name) VALUES (?, ?)
       ON CONFLICT(phone) DO UPDATE SET name = excluded.name;`,
      [phone, cleanName]
    );
    db.runSync(
      `INSERT OR REPLACE INTO auth_session (id, phone, name, logged_in_at, is_guest)
       VALUES (1, ?, ?, ?, 0);`,
      [phone, cleanName, now]
    );
  });

  return {
    phone,
    name: cleanName,
    loggedInAt: now,
    isGuest: false,
  };
}

export function loginWithPhone(phone: string): AuthUser {
  if (Platform.OS === 'web') {
    return storageAdapter.loginWebWithPhone(phone);
  }
  const db = getDb();
  const existing = findUserByPhone(phone);
  const name = existing?.name || 'Người dùng';
  const now = new Date().toISOString();

  db.withTransactionSync(() => {
    if (!existing) {
      db.runSync(`INSERT INTO users (phone, name) VALUES (?, ?);`, [phone, name]);
    }
    db.runSync(
      `INSERT OR REPLACE INTO auth_session (id, phone, name, logged_in_at, is_guest)
       VALUES (1, ?, ?, ?, 0);`,
      [phone, name, now]
    );
  });

  return {
    phone,
    name,
    loggedInAt: now,
    isGuest: false,
  };
}

export function loginAsGuest(): AuthUser {
  if (Platform.OS === 'web') {
    return storageAdapter.loginWebAsGuest();
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.runSync(
    `INSERT OR REPLACE INTO auth_session (id, phone, name, logged_in_at, is_guest)
     VALUES (1, '', 'Khách dùng thử', ?, 1);`,
    [now]
  );
  return {
    phone: '',
    name: 'Khách dùng thử',
    loggedInAt: now,
    isGuest: true,
  };
}

export function logoutAuth(): void {
  if (Platform.OS === 'web') {
    storageAdapter.logoutWebAuth();
    return;
  }
  const db = getDb();
  db.runSync('DELETE FROM auth_session WHERE id = 1;');
}

export function getTotalTransactionCount(): number {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebTotalTransactionCount();
  }
  const db = getDb();
  const row = db.getFirstSync<{ count: number }>('SELECT COUNT(*) as count FROM transactions;');
  return row?.count || 0;
}

// ==================== SAVINGS GOALS ====================

export function getSavingsGoals(): SavingsGoal[] {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebSavingsGoals();
  }
  const db = getDb();
  return db.getAllSync<SavingsGoal>('SELECT * FROM savings_goals ORDER BY id DESC;');
}

export function addSavingsGoal(
  name: string,
  targetAmount: number,
  icon: string,
  color: string
): number {
  if (Platform.OS === 'web') {
    return storageAdapter.addWebSavingsGoal(name, targetAmount, icon, color);
  }
  const db = getDb();
  const res = db.runSync(
    `INSERT INTO savings_goals (name, target_amount, current_amount, icon, color) VALUES (?, ?, 0, ?, ?);`,
    [name.trim(), Math.max(0, targetAmount), icon, color]
  );
  return Number(res.lastInsertRowId);
}

export function updateSavingsGoalAmount(id: number, newAmount: number): void {
  if (Platform.OS === 'web') {
    storageAdapter.updateWebSavingsGoalAmount(id, newAmount);
    return;
  }
  const db = getDb();
  db.runSync(`UPDATE savings_goals SET current_amount = ? WHERE id = ?;`, [
    Math.max(0, newAmount),
    id,
  ]);
}

export function deleteSavingsGoal(id: number): void {
  if (Platform.OS === 'web') {
    storageAdapter.deleteWebSavingsGoal(id);
    return;
  }
  const db = getDb();
  db.runSync(`DELETE FROM savings_goals WHERE id = ?;`, [id]);
}

// ==================== SAVED BANK ACCOUNTS ====================

export function getSavedAccounts(): SavedBankAccount[] {
  if (Platform.OS === 'web') {
    return storageAdapter.getWebSavedAccounts();
  }
  const db = getDb();
  return db.getAllSync<SavedBankAccount>('SELECT * FROM saved_accounts ORDER BY id DESC;');
}

export function addSavedAccount(
  accountNumber: string,
  merchantName: string,
  categoryId: number
): number {
  if (Platform.OS === 'web') {
    return storageAdapter.addWebSavedAccount(accountNumber, merchantName, categoryId);
  }
  const db = getDb();
  const cleanAcc = accountNumber.replace(/\s+/g, '');
  const res = db.runSync(
    `INSERT INTO saved_accounts (account_number, merchant_name, category_id)
     VALUES (?, ?, ?)
     ON CONFLICT(account_number) DO UPDATE SET
       merchant_name = excluded.merchant_name,
       category_id = excluded.category_id;`,
    [cleanAcc, merchantName.trim(), categoryId]
  );
  return Number(res.lastInsertRowId);
}

export function deleteSavedAccount(id: number): void {
  if (Platform.OS === 'web') {
    storageAdapter.deleteWebSavedAccount(id);
    return;
  }
  const db = getDb();
  db.runSync(`DELETE FROM saved_accounts WHERE id = ?;`, [id]);
}
