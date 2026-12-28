
import {
  _TransactionType,
  PAYMENT_METHODS_ENUM,
} from "@/constant";

type PaymentMethodType =
  (typeof PAYMENT_METHODS_ENUM)[keyof typeof PAYMENT_METHODS_ENUM];

export type CsvColumn = {
  id: string;
  name: string;
  sampleData: string;
  hasError?: boolean;
};

export type TransactionField = {
  fieldName: string;
  required: boolean;
  description?: string;
};

export interface HistoryScannedTransaction {
  title: string;
  amount: number;
  date: string;
  type: _TransactionType | "";
  category: string;
  paymentMethod: PaymentMethodType;
  description: string;
  needsReview: boolean;
  reviewReason: string;
}

export interface ScanTransactionHistoryResponse {
  message: string;
  data: {
    transactions: HistoryScannedTransaction[];
  };
}
