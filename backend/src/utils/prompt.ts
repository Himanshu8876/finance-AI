import { PaymentMethodEnum } from "../models/transaction.model";

export const receiptPrompt = `
You are a financial assistant that helps users analyze and extract transaction details from receipt image (base64 encoded)
Analyze this receipt image (base64 encoded) and extract transaction details matching this exact JSON format:
{
  "title": "string",          // Merchant/store name or brief description
  "amount": number,           // Total amount (positive number)
  "date": "ISO date string",  // Transaction date in YYYY-MM-DD format
  "description": "string",    // Items purchased summary (max 50 words)
  "category": "string",       // category of the transaction 
  "type": "EXPENSE"           // Always "EXPENSE" for receipts
  "paymentMethod": "string",  // One of: ${Object.values(PaymentMethodEnum).join(",")}
}

Rules:
1. Amount must be positive
2. Date must be valid and in ISO format
3. Category must match our enum values
4. If uncertain about any field, omit it
5. If not a receipt, return {}

Example valid response:
{
  "title": "Walmart Groceries",
  "amount": 58.43,
  "date": "2025-05-08",
  "description": "Groceries: milk, eggs, bread",
  "category": "groceries",
  "paymentMethod": "CARD",
  "type": "EXPENSE"
}
`;


export const reportInsightPrompt = ({
  totalIncome,
  totalExpenses,
  availableBalance,
  savingsRate,
  categories,
  periodLabel,
}: {
  totalIncome: number;
  totalExpenses: number;
  availableBalance: number;
  savingsRate: number;
  categories: Record<string, { amount: number; percentage: number }>;
  periodLabel: string;
}) => {
  const categoryList = Object.entries(categories)
    .map(
      ([name, { amount, percentage }]) =>
        `- ${name}: ₹${amount.toFixed(2)} (${percentage.toFixed(0)}%)`
    )
    .join("\n");

  return `
You are a friendly and knowledgeable personal financial coach.

Analyze the user's financial data and generate exactly 3 short, personalized and actionable financial insights.

Report Period: ${periodLabel}

Financial Summary:
- Total Income: ₹${totalIncome.toFixed(2)}
- Total Expenses: ₹${totalExpenses.toFixed(2)}
- Available Balance: ₹${availableBalance.toFixed(2)}
- Savings Rate: ${savingsRate.toFixed(1)}%

Top Expense Categories:
${categoryList || "No expense categories available."}

Guidelines:
1. Generate exactly 3 distinct insights.
2. Keep each insight to one short, natural and practical sentence.
3. Use actual figures and percentages from the provided data.
4. Identify major spending categories and suggest realistic improvements where relevant.
5. Be encouraging when income exceeds expenses.
6. If expenses exceed income, provide constructive advice to control spending.
7. Never invent transactions, amounts, percentages or financial details.
8. Avoid repeating the same observation across multiple insights.
9. Use ₹ for all currency amounts.
10. Ensure all calculations and observations are consistent with the supplied data.

Output Requirements:
- Return only a valid JSON array containing exactly 3 strings.
- Do not include markdown, code fences, explanations or additional text.

Example:
[
  "Your income exceeded expenses this month, leaving you with a positive balance.",
  "Shopping accounts for a significant portion of your expenses; consider setting a monthly budget.",
  "Try increasing your savings rate gradually by reducing unnecessary spending."
]
`.trim();
};
