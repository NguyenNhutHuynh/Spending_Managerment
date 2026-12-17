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
import * as storageAdapter from './storageAdapter';

export interface GetTransactionsOptions {
  startDate?: string;
  endDate?: string;
  type?: TransactionType;
  searchQuery?: string;
}

export function initDatabase(): void {
  storageAdapter.initWebStorage();
}

export function getSettings(): Setting {
  return storageAdapter.getWebSettings();
}

export function updateSettings(
  initialBalance: number,
  cycleStartDay: number,
  monthlyBudget?: number
): void {
  storageAdapter.updateWebSettings(initialBalance, cycleStartDay, monthlyBudget);
}

export function updateReminderSetting(enabled: boolean): void {
  storageAdapter.updateWebReminderSetting(enabled);
}

export function getCategories(type?: TransactionType): Category[] {
  return storageAdapter.getWebCategories(type);
}

export function addCategory(
  name: string,
  type: TransactionType,
  icon: string,
  color: string
): number {
  return storageAdapter.addWebCategory(name, type, icon, color);
}

export function deleteCategory(id: number): boolean {
  return storageAdapter.deleteWebCategory(id);
}

export function getTransactions(options: GetTransactionsOptions = {}): Transaction[] {
  return storageAdapter.getWebTransactions(options);
}

export function getTransactionsByRange(
  startISO: string,
  endISO: string,
  type?: TransactionType
): Transaction[] {
  return storageAdapter.getWebTransactionsByRange(startISO, endISO, type);
}

export function getTransactionById(id: number): Transaction | null {
  return storageAdapter.getWebTransactionById(id);
}

export function addTransaction(
  categoryId: number,
  amount: number,
  type: TransactionType,
  note: string,
  transactionDate: string,
  photoUri?: string
): number {
  return storageAdapter.addWebTransaction(categoryId, amount, type, note, transactionDate, photoUri);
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
  storageAdapter.updateWebTransaction(id, categoryId, amount, type, note, transactionDate, photoUri);
}

export function deleteTransaction(id: number): void {
  storageAdapter.deleteWebTransaction(id);
}

export function getOverallBalance(): {
  initialBalance: number;
  totalIncomeAllTime: number;
  totalExpenseAllTime: number;
  currentBalance: number;
} {
  return storageAdapter.getWebOverallBalance();
}

export function getAllTimeTotals(): {
  initialBalance: number;
  totalIncomeAllTime: number;
  totalExpenseAllTime: number;
  currentBalance: number;
} {
  return storageAdapter.getWebAllTimeTotals();
}

export function getCycleSummary(
  startISO: string,
  endISO: string
): {
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
} {
  return storageAdapter.getWebCycleSummary(startISO, endISO);
}

export function getCategoryBreakdown(
  startISO: string,
  endISO: string,
  type: TransactionType
): CategoryBreakdown[] {
  return storageAdapter.getWebCategoryBreakdown(startISO, endISO, type);
}

export function getLast6CyclesSummary(cycleStartDay: number): CycleTrendItem[] {
  return storageAdapter.getWebLast6CyclesSummary(cycleStartDay);
}

export function exportAllDataToJSON(): string {
  return storageAdapter.exportWebAllDataToJSON();
}

export function importDataFromJSON(jsonString: string): {
  categoriesCount: number;
  transactionsCount: number;
} {
  return storageAdapter.importWebDataFromJSON(jsonString);
}

export function getAuthSession(): AuthUser | null {
  return storageAdapter.getWebAuthSession();
}

export function findUserByPhone(phone: string): { phone: string; name: string } | null {
  return storageAdapter.findWebUserByPhone(phone);
}

export function registerWithPhone(phone: string, name: string): AuthUser {
  return storageAdapter.registerWebWithPhone(phone, name);
}

export function loginWithPhone(phone: string): AuthUser {
  return storageAdapter.loginWebWithPhone(phone);
}

export function loginAsGuest(): AuthUser {
  return storageAdapter.loginWebAsGuest();
}

export function logoutAuth(): void {
  storageAdapter.logoutWebAuth();
}

export function getTotalTransactionCount(): number {
  return storageAdapter.getWebTotalTransactionCount();
}

export function getSavingsGoals(): SavingsGoal[] {
  return storageAdapter.getWebSavingsGoals();
}

export function addSavingsGoal(
  name: string,
  targetAmount: number,
  icon: string,
  color: string
): number {
  return storageAdapter.addWebSavingsGoal(name, targetAmount, icon, color);
}

export function updateSavingsGoalAmount(id: number, newAmount: number): void {
  storageAdapter.updateWebSavingsGoalAmount(id, newAmount);
}

export function deleteSavingsGoal(id: number): void {
  storageAdapter.deleteWebSavingsGoal(id);
}

export function getSavedAccounts(): SavedBankAccount[] {
  return storageAdapter.getWebSavedAccounts();
}

export function addSavedAccount(
  accountNumber: string,
  merchantName: string,
  categoryId: number
): number {
  return storageAdapter.addWebSavedAccount(accountNumber, merchantName, categoryId);
}

export function deleteSavedAccount(id: number): void {
  storageAdapter.deleteWebSavedAccount(id);
}
