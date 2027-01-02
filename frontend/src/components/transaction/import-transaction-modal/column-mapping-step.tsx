import { useMemo, useState } from "react";

import {
  BanIcon,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  HelpCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CsvColumn, TransactionField } from "@/@types/transaction.type";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ColumnMappingStepProps = {
  csvColumns: CsvColumn[];
  transactionFields: TransactionField[];
  mappings: Record<string, string>;
  onComplete: (mappings: Record<string, string>) => void;
  onBack: () => void;
};

type AvailableAttributeType =
  | { fieldName: string; required?: never } // For the "Do not import" option
  | TransactionField; // For the actual fields

const ColumnMappingStep = ({
  csvColumns,
  transactionFields,
  onComplete,
  onBack,
  ...props
}: ColumnMappingStepProps) => {
  const [mappings, setMappings] = useState<Record<string, string>>(
    props.mappings || {}
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const availableAttributes: AvailableAttributeType[] = useMemo(
    () => [{ fieldName: "Skip" }, ...transactionFields],
    [transactionFields]
  );

  const handleMappingChange = (csvColumn: string, field: string) => {
    setMappings((prev) => ({
      ...prev,
      [csvColumn]: field,
    }));

    if (errors[csvColumn]) {
      //delete the csvColumn from errors
      delete errors[csvColumn];
      setErrors((prev) => ({ ...prev }));
    }
  };

  console.log(mappings, "mapping");

  const validateMappings = () => {
    const newErrors: Record<string, string> = {};
    const usedFields = new Set<string>();
    Object.entries(mappings).forEach(([csvColumn, field]) => {
      if (field !== "Skip" && usedFields.has(field)) {
        newErrors[csvColumn] = "Field already mapped";
      }
      if (field !== "Skip") usedFields.add(field);
    });
    setErrors(newErrors);

    if (Object.keys(newErrors).length === 0) {
      const finalMappings = Object.fromEntries(
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        Object.entries(mappings).filter(([_, field]) => field !== "Skip")
      );

      console.log(finalMappings, "maning");
      onComplete(finalMappings);
    }
  };

  const hasRequiredMappings = transactionFields.every(
    (field) =>
      !field.required || Object.values(mappings).includes(field.fieldName)
  );

  // Calculate the count of non-"none" mappings
  const validMappingsCount = Object.values(mappings).filter(
    (field) => field !== "Skip"
  ).length;

  const hasErrors = Object.keys(errors).length > 0;

  return (
    <div className="space-y-6">
      <DialogHeader>
        <DialogTitle>Map CSV Columns</DialogTitle>
        <DialogDescription>
          Match the columns from your file to the transaction fields
        </DialogDescription>
      </DialogHeader>

      <div className="border rounded-md overflow-y-auto max-w-full">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="w-1/2">CSV Column</TableHead>
              <TableHead className="w-1/2">Transaction Field</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {csvColumns.map((column) => (
              <TableRow
                key={column.id}
                className={column.hasError ? "!bg-red-50" : ""}
              >
                <TableCell className="pl-3 sm:pl-6 whitespace-normal">
                  <div className="flex min-w-0 items-start gap-2">
                    <FileSpreadsheet className="h-5 w-5 shrink-0 text-green-500" />
                    <span
                      className="min-w-0 break-words whitespace-normal"
                      title={column.name}
                    >
                      {column.name}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="pl-2 sm:pl-8 whitespace-normal">
                  <div className="flex w-full min-w-0 items-center gap-0">
                    <span
                      className="mr-2 shrink-0"
                      title="Select the transaction field this CSV column represents"
                    >
                      <HelpCircle className="h-5 w-5 text-slate-400" />
                    </span>
                    <div className="w-full min-w-0">
                      <Select
                        value={mappings[column.name] || ""}
                        onValueChange={(value) =>
                          handleMappingChange(column.name, value)
                        }
                      >
                        <SelectTrigger
                          className="w-full min-w-0 border-none shadow-none focus:ring-0 pl-0"
                          title={
                            mappings[column.name] ||
                            "Select a transaction field"
                          }
                        >
                          <SelectValue
                            className="!text-muted-foreground min-w-0 w-full capitalize"
                            placeholder="Select a field"
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {availableAttributes.map((attr) => {
                            const isDisabled =
                              attr.fieldName !== "Skip" &&
                              attr.fieldName !== mappings[column.name] &&
                              Object.values(mappings).includes(attr.fieldName);

                            return (
                              <SelectItem
                                key={attr.fieldName}
                                value={attr.fieldName}
                                className="w-full flex items-center justify-between gap-2"
                                disabled={isDisabled}
                              >
                                <span className="flex-1 capitalize">
                                  {attr.fieldName}
                                  {attr?.required && (
                                    <span className="text-red-500"> *</span>
                                  )}
                                </span>
                                {isDisabled && (
                                  <BanIcon className="currentColor size-4" />
                                )}
                              </SelectItem>
                            );
                          })}
                        </SelectContent>
                      </Select>
                      {errors[column.name] && (
                        <p className="text-[10px] text-red-500">
                          {errors[column.name]}
                        </p>
                      )}
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex justify-between">
        <Button variant="outline" onClick={onBack}>
          <ChevronLeft className="w-4 h-4 mr-2" />
          Back
        </Button>
        <Button
          onClick={validateMappings}
          disabled={!hasRequiredMappings || hasErrors}
        >
          Continue ({validMappingsCount}/{transactionFields.length})
          <ChevronRight className="w-4 h-4 ml-2" />
        </Button>
      </div>
    </div>
  );
};

export default ColumnMappingStep;