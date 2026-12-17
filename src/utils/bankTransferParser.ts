import { Category, SavedBankAccount } from '../types';

const FOOD_KEYWORDS = [
  'an uong',
  'quan an',
  'nha hang',
  'com tam',
  'com van phong',
  'com ga',
  'pho ',
  'bun ',
  'hu tieu',
  'mi quang',
  'banh mi',
  'tra sua',
  'cafe',
  'ca phe',
  'coffee',
  'highlands',
  'phuc long',
  'starbucks',
  'katinat',
  'mixue',
  'gong cha',
  'grabfood',
  'shopeefood',
  'beamin',
  'baemin',
  'kfc',
  'jollibee',
  'lotteria',
  'pizza',
  'lau ',
  'nuong',
  'bbq',
  'buffet',
  'bakery',
  'food',
  'drink',
  'bistro',
  'kitchen',
  'quan nhao',
  'an vat',
  'chao ',
  'xoi ',
];

function removeVietnameseTones(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export interface ParsedTransferResult {
  matched: boolean;
  amount: number | null;
  accountNumber: string | null;
  matchedSavedAccount: SavedBankAccount | null;
  isFoodRelated: boolean;
  suggestedCategoryId: number | null;
  suggestedNote: string;
}

/**
 * Phân tích nội dung tin nhắn / biến động số dư chuyển khoản hoặc STK
 */
export function parseBankTransferText(
  rawText: string,
  savedAccounts: SavedBankAccount[],
  expenseCategories: Category[]
): ParsedTransferResult {
  const text = rawText.trim();
  const normalized = removeVietnameseTones(text);

  // 1. Tìm danh mục "Ăn uống" làm mặc định cho ăn uống
  const foodCategory =
    expenseCategories.find((c) => removeVietnameseTones(c.name).includes('an uong')) ||
    expenseCategories[0] ||
    null;

  // 2. Trích xuất các chuỗi số có thể là STK (6 - 16 chữ số)
  const digitTokens = text.match(/\b\d{6,16}\b/g) || [];
  let matchedSavedAccount: SavedBankAccount | null = null;
  let detectedAccountNumber: string | null = null;

  for (const token of digitTokens) {
    const found = savedAccounts.find((acc) => acc.account_number === token);
    if (found) {
      matchedSavedAccount = found;
      detectedAccountNumber = token;
      break;
    }
  }

  // Nếu chưa khớp STK đã lưu, thử tìm STK theo từ khóa "STK / TK / den"
  if (!detectedAccountNumber) {
    const stkMatch = text.match(/(?:stk|tk|den|toi|tai khoan)[:\s]*(\d{6,16})/i);
    if (stkMatch && stkMatch[1]) {
      detectedAccountNumber = stkMatch[1];
    } else if (digitTokens.length > 0 && /^\d{6,16}$/.test(text)) {
      detectedAccountNumber = text;
    }
  }

  // 3. Trích xuất số tiền (ưu tiên số có VND/đ/d hoặc dấu phân cách phẩy/chấm)
  let detectedAmount: number | null = null;
  const currencyMatch = text.match(/[-+]?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,9})\s*(?:vnd|vnđ|đ|d\b)/i);
  if (currencyMatch && currencyMatch[1]) {
    const cleanNum = parseInt(currencyMatch[1].replace(/[.,]/g, ''), 10);
    if (Number.isFinite(cleanNum) && cleanNum > 0) {
      detectedAmount = cleanNum;
    }
  } else {
    const formattedMatch = text.match(/[-+]?\s*(\d{1,3}(?:[.,]\d{3})+)/);
    if (formattedMatch && formattedMatch[1]) {
      const cleanNum = parseInt(formattedMatch[1].replace(/[.,]/g, ''), 10);
      if (Number.isFinite(cleanNum) && cleanNum >= 1000) {
        detectedAmount = cleanNum;
      }
    }
  }

  // 4. Kiểm tra từ khóa ăn uống
  const paddedNormalized = ` ${normalized} `;
  const isFoodKeyword = FOOD_KEYWORDS.some((kw) => paddedNormalized.includes(kw));
  const isFoodRelated = Boolean(matchedSavedAccount) || isFoodKeyword;

  // 5. Tạo ghi chú và gợi ý danh mục
  let suggestedCategoryId: number | null = null;
  let suggestedNote = '';

  if (matchedSavedAccount) {
    suggestedCategoryId = matchedSavedAccount.category_id;
    suggestedNote = `CK ${matchedSavedAccount.merchant_name} (STK ${matchedSavedAccount.account_number})`;
  } else if (isFoodKeyword) {
    suggestedCategoryId = foodCategory ? foodCategory.id : null;
    suggestedNote = detectedAccountNumber
      ? `CK ăn uống (STK ${detectedAccountNumber})`
      : 'Chuyển khoản ăn uống';
  } else if (detectedAccountNumber) {
    suggestedNote = `Chuyển khoản STK ${detectedAccountNumber}`;
  }

  return {
    matched: Boolean(matchedSavedAccount || isFoodKeyword || detectedAmount),
    amount: detectedAmount,
    accountNumber: detectedAccountNumber,
    matchedSavedAccount,
    isFoodRelated,
    suggestedCategoryId,
    suggestedNote,
  };
}
