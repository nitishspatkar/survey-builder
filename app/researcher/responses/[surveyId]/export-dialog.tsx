"use client";

import { useMemo, useState } from "react";
import {
  buildExportTable,
  DEFAULT_EXPORT_OPTIONS,
  type ExportOptions,
} from "@/lib/survey/export";
import type { SurveyRecord } from "@/lib/survey/catalog";
import type { SurveyResponseRecord } from "@/lib/survey/responses";

type ExportDialogProps = {
  survey: SurveyRecord;
  responses: SurveyResponseRecord[];
  run: "pilot" | "live";
  limitToListed?: boolean;
};

export function ExportDialog({
  survey,
  responses,
  run,
  limitToListed = false,
}: ExportDialogProps) {
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<ExportOptions>({
    ...DEFAULT_EXPORT_OPTIONS,
    run,
  });

  const preview = useMemo(
    () => buildExportTable(survey, responses, { ...options, run }),
    [survey, responses, options, run],
  );
  const excludedCount = responses.filter((response) => response.excluded).length;
  const runLabel = run === "pilot" ? "pilot" : "live";

  const download = () => {
    const params = new URLSearchParams({
      format: options.format,
      multi: options.multiChoice,
      values: options.values,
      labelRow: options.labelRow ? "yes" : "no",
      includeExcluded: options.includeExcluded ? "yes" : "no",
      run,
    });
    if (limitToListed) {
      params.set("responseIds", responses.map((response) => response.id).join(","));
    }
    const anchor = document.createElement("a");
    anchor.href = `/researcher/responses/${survey.id}/export?${params.toString()}`;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-[9px] border border-[#dbe1ea] px-3.5 py-2 text-sm hover:bg-[#f1f5f9]"
      >
        Export
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
          <button
            type="button"
            aria-label="Close export dialog"
            className="absolute inset-0 bg-[rgba(11,18,32,0.4)]"
            onClick={() => setOpen(false)}
          />
          <div className="relative flex max-h-[90vh] w-full max-w-[820px] flex-col gap-5 overflow-auto rounded-2xl bg-white p-7 shadow-[0_20px_60px_rgba(15,23,42,0.25)]">
            <div>
              <h2 className="m-0 text-xl font-semibold tracking-[-0.02em]">
                Export {runLabel} responses
              </h2>
              <p className="mt-1.5 text-sm text-gitter-muted">
                {preview.rows.length} rows × {preview.columns.length} columns.
                {excludedCount > 0
                  ? ` ${excludedCount} excluded response(s) left out.`
                  : ""}{" "}
                Blank cells mean the question was not shown.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {(
                [
                  {
                    key: "format" as const,
                    title: "Format",
                    choices: [
                      ["csv", "CSV"],
                      ["xlsx", "Excel"],
                    ] as const,
                  },
                  {
                    key: "multiChoice" as const,
                    title: "Multiple choice",
                    choices: [
                      ["cols", "One column per option"],
                      ["one", "Single column"],
                    ] as const,
                  },
                  {
                    key: "values" as const,
                    title: "Values",
                    choices: [
                      ["labels", "Labels"],
                      ["codes", "Numeric codes"],
                    ] as const,
                  },
                  {
                    key: "labelRow" as const,
                    title: "Label row under header",
                    choices: [
                      [true, "Include"],
                      [false, "Omit"],
                    ] as const,
                  },
                ] as const
              ).map((group) => (
                <div key={group.title}>
                  <div className="mb-2 text-[13px] font-medium text-gitter-muted-2">
                    {group.title}
                  </div>
                  <div className="flex flex-wrap gap-1 rounded-[10px] bg-[#eef2f7] p-1">
                    {group.choices.map(([value, label]) => {
                      const selected = options[group.key] === value;
                      return (
                        <button
                          key={String(value)}
                          type="button"
                          onClick={() =>
                            setOptions((prev) => ({ ...prev, [group.key]: value }))
                          }
                          className={`rounded-[8px] px-3 py-2 text-[13px] ${
                            selected
                              ? "bg-white shadow-[0_1px_3px_rgba(15,23,42,0.15)]"
                              : "bg-transparent"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="overflow-auto rounded-[12px] border border-gitter-line">
              <table className="min-w-full border-collapse text-[12.5px]">
                <thead>
                  <tr>
                    {preview.columns.slice(0, 8).map((column) => (
                      <th
                        key={column.id}
                        className="sticky top-0 border-b border-gitter-line bg-[#f9fafc] px-3 py-2 text-left font-mono font-medium text-gitter-blue"
                      >
                        {column.id}
                        <div className="max-w-[170px] truncate font-sans font-normal text-gitter-muted">
                          {column.label}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 4).map((row, index) => (
                    <tr key={index}>
                      {row.slice(0, 8).map((cell, cellIndex) => (
                        <td
                          key={`${index}-${cellIndex}`}
                          className="max-w-[170px] truncate border-b border-[#f1f4f8] px-3 py-1.5"
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="h-[42px] rounded-[10px] border border-[#dbe1ea] bg-white px-[18px] text-[14.5px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={download}
                className="h-[42px] rounded-[10px] bg-gitter-blue px-5 text-[14.5px] font-medium text-white"
              >
                Download {options.format === "csv" ? "CSV" : "Excel"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
