"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { X, Upload, Download, CheckCircle, AlertCircle, Loader2, FileSpreadsheet } from "lucide-react";
import { downloadCsv } from "@/lib/csv";

export interface ParsedResult<T> {
  valid: T[];
  duplicates: number;
  errors: { line: number; message: string }[];
  fatal?: string;
}

export default function ImportModal<T>({
  title,
  noun,
  columnsHint,
  templateFilename,
  template,
  maxRows,
  existingIds,
  parse,
  onClose,
  onImport,
}: {
  title: string;
  noun: string; // e.g. "students"
  columnsHint: string;
  templateFilename: string;
  template: string;
  maxRows: number;
  existingIds: Set<string>;
  parse: (text: string, existingIds: Set<string>) => ParsedResult<T>;
  onClose: () => void;
  onImport: (rows: T[], onProgress: (done: number, total: number) => void) => Promise<number>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedResult<T> | null>(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [imported, setImported] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setImported(null);
    setFileName(file.name);
    if (file.size > 2 * 1024 * 1024) {
      setParsed({ valid: [], duplicates: 0, errors: [], fatal: "File is too large (max 2 MB)." });
      return;
    }
    const text = await file.text();
    setParsed(parse(text, existingIds));
  };

  const runImport = async () => {
    if (!parsed || importing || parsed.valid.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const count = await onImport(parsed.valid, (done, total) => setProgress({ done, total }));
      setImported(count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4"
      onClick={importing ? undefined : onClose}
    >
      <motion.div
        initial={{ scale: 0.94, y: 20 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.94, y: 20 }}
        transition={{ type: "spring", damping: 28, stiffness: 280 }}
        className="bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-100 rounded-xl flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <h2 className="font-black text-slate-900">{title}</h2>
              <p className="text-xs text-slate-400">
                Upload a CSV file (up to {maxRows.toLocaleString()} {noun})
              </p>
            </div>
          </div>
          <button onClick={onClose} disabled={importing} className="p-2 rounded-xl hover:bg-slate-100 text-slate-500 disabled:opacity-50">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {imported !== null ? (
            <div className="text-center py-8">
              <div className="w-16 h-16 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <CheckCircle className="w-8 h-8 text-emerald-600" />
              </div>
              <h3 className="font-black text-slate-900 text-lg mb-1">Import complete</h3>
              <p className="text-sm text-slate-500">
                {imported} {imported === 1 ? noun.replace(/s$/, "") : noun} added.
              </p>
              <button onClick={onClose} className="mt-5 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm">
                Done
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => downloadCsv(templateFilename, template)}
                className="text-sm font-bold text-emerald-600 hover:underline flex items-center gap-1.5"
              >
                <Download className="w-4 h-4" /> Download CSV template
              </button>

              <div
                onClick={() => fileRef.current?.click()}
                className="border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-2xl p-8 text-center cursor-pointer transition-colors"
              >
                <Upload className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-slate-700">{fileName || "Click to choose a .csv file"}</p>
                <p className="text-xs text-slate-400 mt-1">{columnsHint}</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                    e.target.value = "";
                  }}
                />
              </div>

              {parsed?.fatal && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  {parsed.fatal}
                </div>
              )}

              {parsed && !parsed.fatal && (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-emerald-50 rounded-xl p-3">
                      <div className="text-xl font-black text-emerald-700">{parsed.valid.length}</div>
                      <div className="text-xs text-emerald-700 font-semibold">Ready</div>
                    </div>
                    <div className="bg-amber-50 rounded-xl p-3">
                      <div className="text-xl font-black text-amber-700">{parsed.duplicates}</div>
                      <div className="text-xs text-amber-700 font-semibold">Already exist</div>
                    </div>
                    <div className="bg-red-50 rounded-xl p-3">
                      <div className="text-xl font-black text-red-600">{parsed.errors.length}</div>
                      <div className="text-xs text-red-600 font-semibold">Invalid rows</div>
                    </div>
                  </div>

                  {parsed.errors.length > 0 && (
                    <div className="bg-slate-50 rounded-xl p-3 max-h-32 overflow-y-auto space-y-1">
                      {parsed.errors.slice(0, 20).map((er) => (
                        <p key={er.line} className="text-xs text-slate-600">
                          <span className="font-bold">Row {er.line}:</span> {er.message}
                        </p>
                      ))}
                      {parsed.errors.length > 20 && (
                        <p className="text-xs text-slate-400">…and {parsed.errors.length - 20} more</p>
                      )}
                    </div>
                  )}
                  <p className="text-xs text-slate-400">
                    Invalid rows and records that already exist are skipped. Nothing existing is overwritten.
                  </p>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  {error}
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <button onClick={onClose} disabled={importing} className="flex-1 py-3 border-2 border-slate-200 hover:border-slate-300 disabled:opacity-60 text-slate-700 font-bold rounded-xl text-sm">
                  Cancel
                </button>
                <button
                  onClick={runImport}
                  disabled={importing || !parsed || !!parsed.fatal || parsed.valid.length === 0}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-sm flex items-center justify-center gap-2"
                >
                  {importing ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> {progress.done}/{progress.total}</>
                  ) : (
                    <>Import {parsed && !parsed.fatal ? parsed.valid.length : ""} {noun}</>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}