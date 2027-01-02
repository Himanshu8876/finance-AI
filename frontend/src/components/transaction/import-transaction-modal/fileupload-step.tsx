import { toast } from "sonner";
import { usePapaParse } from "react-papaparse";
import { FileUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useRef } from "react";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MAX_FILE_SIZE, MAX_IMPORT_LIMIT } from "@/constant";
import { useProgressLoader } from "@/hooks/use-progress-loader";

interface CsvRow {
  [key: string]: string | undefined; // Define that rows can be indexed with strings
}

const normalizeCsvHeader = (header: string) =>
  header.replace(/\uFEFF/g, "").trim();

const detectUtf16WithoutBom = (bytes: Uint8Array) => {
  const sample = bytes.slice(0, Math.min(bytes.length, 4096));
  let evenNulls = 0;
  let oddNulls = 0;
  let pairs = 0;

  for (let index = 0; index + 1 < sample.length; index += 2) {
    pairs++;
    if (sample[index] === 0) evenNulls++;
    if (sample[index + 1] === 0) oddNulls++;
  }

  if (pairs === 0) return null;
  if (oddNulls / pairs > 0.3 && evenNulls / pairs < 0.1) return "utf-16le";
  if (evenNulls / pairs > 0.3 && oddNulls / pairs < 0.1) return "utf-16be";
  return null;
};

const decodeCsvBuffer = (buffer: ArrayBuffer) => {
  const bytes = new Uint8Array(buffer);
  const hasUtf32Bom =
    (bytes[0] === 0xff &&
      bytes[1] === 0xfe &&
      bytes[2] === 0 &&
      bytes[3] === 0) ||
    (bytes[0] === 0 &&
      bytes[1] === 0 &&
      bytes[2] === 0xfe &&
      bytes[3] === 0xff);

  if (hasUtf32Bom) {
    throw new Error("UTF-32 CSV files are not supported.");
  }

  let encoding = "utf-8";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = "utf-16le";
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = "utf-16be";
  else if (
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    encoding = "utf-8";
  } else {
    encoding = detectUtf16WithoutBom(bytes) || "utf-8";
  }

  try {
    return new TextDecoder(encoding, {
      fatal: encoding === "utf-8",
      ignoreBOM: false,
    }).decode(buffer);
  } catch {
    throw new Error(
      "The CSV encoding is not supported. Save the file as UTF-8 or UTF-16 and try again."
    );
  }
};

type FileUploadStepProps = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onFileUpload: (file: File, columns: any[], data: any[]) => void;
};

const FileUploadStep = ({ onFileUpload }: FileUploadStepProps) => {
  const { readString } = usePapaParse();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const {
    progress,
    isLoading,
    startProgress,
    updateProgress,
    doneProgress,
    resetProgress,
  } = useProgressLoader({ initialProgress: 10, completionDelay: 500 });

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      toast.error(
        `File size exceeds the limit of ${MAX_FILE_SIZE / 1024 / 1024} MB`
      );
      return;
    }
    resetProgress(); // Clear any previous progress
    startProgress();

    try {
      const fileText = decodeCsvBuffer(await file.arrayBuffer());
      // Then parse the CSV text
      readString<CsvRow>(fileText, {
        header: true,
        skipEmptyLines: true,
        transformHeader: normalizeCsvHeader,
        complete: (results) => {
          const parseErrors = results.errors.filter(
            (error) => error.code !== "UndetectableDelimiter"
          );
          if (parseErrors.length > 0) {
            toast.error(
              "The CSV file is malformed. Check its quotes, delimiters, and row formatting."
            );
            resetProgress();
            return;
          }

          if (!results.meta.fields?.length) {
            toast.error(
              "The CSV file has no readable column headers. Add a header row and try again."
            );
            resetProgress();
            return;
          }

          if (results.data.length > MAX_IMPORT_LIMIT) {
            toast.error(
              `You can only import up to ${MAX_IMPORT_LIMIT} transactions.`
            );
            resetProgress();
            return;
          }

          updateProgress(40);

          const columns =
            results.meta.fields?.map((name: string) => ({
              id: name,
              name,
              sampleData:
                results.data[0]?.[name]?.slice(0, MAX_IMPORT_LIMIT) || "",
            })) || [];

          doneProgress();

          setTimeout(() => {
            onFileUpload(file, columns, results.data);
          }, 500);
        },
        error: (error) => {
          console.error("Error parsing CSV:", error);
          toast.error("The CSV file could not be parsed. Check the file and try again.");
          resetProgress();
        },
      });
    } catch (error) {
      console.error("Error reading file:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "The CSV file could not be read. Check the file and try again."
      );
      resetProgress();
    }
  };

  return (
    <div className="space-y-6">
      <DialogHeader>
        <DialogTitle>Upload CSV File</DialogTitle>
        <DialogDescription>
          Select a CSV file containing your transaction data
        </DialogDescription>
      </DialogHeader>

      <div
        className="w-full border-2 border-dashed rounded-lg
       text-center"
        style={{
          padding: "32px",
        }}
      >
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept=".csv"
          className="hidden"
        />

        <Button
          size="lg"
          className="!bg-[var(--secondary-dark-color)] text-white min-w-44"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading}
        >
          <FileUp className="w-6.5 h-6.5" />
          Select File
        </Button>

        {fileInputRef.current?.files?.[0] ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Selected: {fileInputRef.current?.files?.[0].name}
          </p>
        ) : (
          <div className="text-xs text-muted-foreground mt-3">
            Maximum file size: 5MB
          </div>
        )}

        {isLoading && (
          <div className="mt-4 space-y-2">
            <Progress value={progress} className="h-2" />
            <p className="text-xs text-muted-foreground">
              Parsing file... {progress}%
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default FileUploadStep