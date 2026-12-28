import { useRef, useState } from "react";
import {
  ImagePlus,
  Loader2,
  AlertTriangle,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  _TRANSACTION_TYPE,
  PAYMENT_METHODS_ENUM,
  CATEGORIES,
} from "@/constant";

import { HistoryScannedTransaction } from "@/features/transaction/transationType";

import {
  useScanTransactionHistoryMutation,
  useBulkImportTransactionMutation,
} from "@/features/transaction/transactionAPI";

import { toast } from "sonner";

const ImportTransactionImageModal = () => {
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [transactions, setTransactions] = useState<HistoryScannedTransaction[]>(
    [],
  );

  const [scanHistory, { isLoading: isScanning }] =
    useScanTransactionHistoryMutation();

  const [bulkImport, { isLoading: isImporting }] =
    useBulkImportTransactionMutation();

  const updateTransaction = (
    index: number,
    field: keyof HistoryScannedTransaction,
    value: string | number | boolean,
  ) => {
    setTransactions((prev) =>
      prev.map((transaction, i) =>
        i === index ? { ...transaction, [field]: value } : transaction,
      ),
    );
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = event.target.files?.[0];
    if (!selectedFile) return;

    if (!selectedFile.type.startsWith("image/")) {
      toast.error("Please select an image");
      return;
    }

    if (selectedFile.size > 5 * 1024 * 1024) {
      toast.error("Image size must be below 5MB");
      return;
    }

    setFile(selectedFile);
    setTransactions([]);
  };

  const handleScan = async () => {
    if (!file) {
      toast.error("Please select an image first");
      return;
    }

    const formData = new FormData();
    formData.append("image", file);

    try {
      const response = await scanHistory(formData).unwrap();

      setTransactions(response.data.transactions);
      toast.success(
        `${response.data.transactions.length} transactions extracted`,
      );
    } catch (error: unknown) {
      const message =
        typeof error === "object" && error !== null && "data" in error
          ? (error as { data?: { message?: string } }).data?.message
          : undefined;

      toast.error(message || "Failed to scan transaction history");
    }
  };

  const handleRemove = (index: number) => {
    setTransactions((prev) => prev.filter((_, i) => i !== index));
  };

  const handleImport = async () => {
    if (transactions.length === 0) {
      toast.error("No transactions to import");
      return;
    }

    const invalidTransaction = transactions.some(
      (tx) =>
        !tx.title.trim() ||
        !Number.isFinite(tx.amount) ||
        tx.amount <= 0 ||
        !tx.date ||
        !tx.type ||
        !tx.category.trim() ||
        !tx.paymentMethod,
    );

    if (invalidTransaction) {
      toast.error("Please correct all required transaction fields");
      return;
    }

    try {
      await bulkImport({
        transactions: transactions.map((tx) => ({
          title: tx.title,
          amount: tx.amount,
          date: new Date(`${tx.date}T00:00:00`).toISOString(),
          type: tx.type as HistoryScannedTransaction["type"] &
            ("INCOME" | "EXPENSE"),
          category: tx.category,
          paymentMethod: tx.paymentMethod,
          description: tx.description,
          isRecurring: false,
        })),
      }).unwrap();

      toast.success("Transactions imported successfully");
      handleClose();
    } catch (error: unknown) {
      const message =
        typeof error === "object" && error !== null && "data" in error
          ? (error as { data?: { message?: string } }).data?.message
          : undefined;

      toast.error(message || "Failed to import transactions");
    }
  };

  const handleClose = () => {
    if (isScanning || isImporting) return;

    setOpen(false);
    setFile(null);
    setTransactions([]);

    if (inputRef.current) {
      inputRef.current.value = "";
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) handleClose();
        else setOpen(true);
      }}
    >
      <Button
        variant="outline"
        className="!shadow-none !cursor-pointer !border-gray-500 !text-white !bg-transparent"
        onClick={() => setOpen(true)}
      >
        <ImagePlus className="mr-2 h-4 w-4" />
        Import from Image
      </Button>

      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import Transactions from Image</DialogTitle>
          <DialogDescription>
            Upload UPI, bank, card or wallet transaction history. AI will
            extract the visible transactions for review.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-dashed p-5 space-y-3">
            <Input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
            />

            {file && (
              <div className="flex items-center justify-between text-sm">
                <span className="truncate">{file.name}</span>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => {
                    setFile(null);
                    setTransactions([]);
                    if (inputRef.current) inputRef.current.value = "";
                  }}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}

            <Button
              className="w-full"
              onClick={handleScan}
              disabled={!file || isScanning || isImporting}
            >
              {isScanning ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Scanning transactions...
                </>
              ) : (
                <>
                  <Upload className="mr-2 h-4 w-4" />
                  Scan Transaction History
                </>
              )}
            </Button>
          </div>

          {transactions.length > 0 && (
            <>
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">
                  Extracted Transactions ({transactions.length})
                </h3>
                <span className="text-xs text-muted-foreground">
                  Review and edit before importing
                </span>
              </div>

              <div className="space-y-4">
                {transactions.map((tx, index) => (
                  <div key={index} className="rounded-lg border p-4 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="font-medium">
                        Transaction {index + 1}
                      </span>

                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleRemove(index)}
                        disabled={isImporting}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>

                    {tx.needsReview && (
                      <div className="flex gap-2 rounded-md bg-amber-50 dark:bg-amber-950/30 p-3 text-sm">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <div>
                          <p className="font-medium">Needs review</p>
                          <p>
                            {tx.reviewReason || "Verify transaction details."}
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label>Title</Label>
                        <Input
                          value={tx.title}
                          onChange={(e) =>
                            updateTransaction(index, "title", e.target.value)
                          }
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>Amount</Label>
                        <Input
                          type="number"
                          min="0"
                          value={tx.amount}
                          onChange={(e) =>
                            updateTransaction(
                              index,
                              "amount",
                              Number(e.target.value),
                            )
                          }
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>Date</Label>
                        <Input
                          type="date"
                          value={tx.date}
                          onChange={(e) =>
                            updateTransaction(index, "date", e.target.value)
                          }
                        />
                      </div>

                      <div className="space-y-1">
                        <Label>Transaction Type</Label>
                        <Select
                          value={tx.type}
                          onValueChange={(value) =>
                            updateTransaction(index, "type", value)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select type" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value={_TRANSACTION_TYPE.INCOME}>
                              Income
                            </SelectItem>
                            <SelectItem value={_TRANSACTION_TYPE.EXPENSE}>
                              Expense
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label>Category</Label>

                        <Select
                          value={tx.category}
                          onValueChange={(value) =>
                            updateTransaction(index, "category", value)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select category" />
                          </SelectTrigger>

                          <SelectContent>
                            {CATEGORIES.map((category) => (
                              <SelectItem
                                key={category.value}
                                value={category.value}
                              >
                                {category.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1">
                        <Label>Payment Method</Label>
                        <Select
                          value={tx.paymentMethod}
                          onValueChange={(value) =>
                            updateTransaction(index, "paymentMethod", value)
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select method" />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.values(PAYMENT_METHODS_ENUM).map(
                              (method) => (
                                <SelectItem key={method} value={method}>
                                  {method.replace(/_/g, " ")}
                                </SelectItem>
                              ),
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label>Description</Label>
                      <Textarea
                        value={tx.description}
                        onChange={(e) =>
                          updateTransaction(
                            index,
                            "description",
                            e.target.value,
                          )
                        }
                      />
                    </div>

                    {tx.needsReview && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          updateTransaction(index, "needsReview", false)
                        }
                      >
                        Mark as reviewed
                      </Button>
                    )}
                  </div>
                ))}
              </div>

              <Button
                className="w-full"
                onClick={handleImport}
                disabled={isImporting || isScanning}
              >
                {isImporting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Importing...
                  </>
                ) : (
                  `Confirm & Import ${transactions.length} Transactions`
                )}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ImportTransactionImageModal;
