"use client";

import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext } from "react-hook-form";

import { Button } from "@/components/ui/button";

import { Field } from "./field";
import { EMPTY_LINE, type FormInvoice } from "./form-model";
import { useReview } from "./review-context";

const COLUMNS: {
  key: keyof typeof EMPTY_LINE;
  label: string;
  numeric?: boolean;
  mono?: boolean;
  width: string;
}[] = [
  { key: "description", label: "Description", width: "min-w-56" },
  { key: "hsn_sac", label: "HSN/SAC", mono: true, width: "w-28" },
  { key: "quantity", label: "Qty", numeric: true, width: "w-24" },
  { key: "unit", label: "Unit", width: "w-20" },
  { key: "rate", label: "Rate", numeric: true, width: "w-28" },
  { key: "discount", label: "Discount", numeric: true, width: "w-24" },
  { key: "taxable_value", label: "Taxable", numeric: true, width: "w-32" },
  { key: "gst_rate", label: "GST %", numeric: true, width: "w-20" },
  { key: "cgst", label: "CGST", numeric: true, width: "w-28" },
  { key: "sgst", label: "SGST", numeric: true, width: "w-28" },
  { key: "igst", label: "IGST", numeric: true, width: "w-28" },
  { key: "cess", label: "Cess", numeric: true, width: "w-24" },
];

export function LineItems() {
  const { control } = useFormContext<FormInvoice>();
  const { fields, append, remove } = useFieldArray({ control, name: "line_items" });
  const { readOnly } = useReview();

  return (
    <div className="flex flex-col gap-3">
      {/* Wider screens: an editable grid that scrolls sideways inside its own box. */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Line items table"
        className="border-line bg-surface relative hidden overflow-x-auto rounded-lg border md:block"
      >
        <table className="w-full text-[13px]">
          <caption className="sr-only">Line items</caption>
          <thead className="bg-surface-2">
            <tr>
              <th scope="col" className="label bg-bg-subtle w-10 px-2 py-2 text-left">
                #
              </th>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  scope="col"
                  className={`label bg-bg-subtle px-1 py-2 ${c.numeric ? "text-right" : "text-left"} ${c.width}`}
                >
                  {c.label}
                </th>
              ))}
              {!readOnly && (
                <th scope="col" className="bg-bg-subtle w-12">
                  <span className="sr-only">Remove</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {fields.map((f, i) => (
              <tr key={f.id} className="border-line border-t align-top">
                <td className="text-fg-muted tabular px-2 pt-3">{i + 1}</td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className={`px-1 py-1.5 ${c.width}`}>
                    <Field
                      path={`line_items.${i}.${c.key}`}
                      label={`Line ${i + 1} ${c.label}`}
                      hideLabel
                      numeric={c.numeric}
                      mono={c.mono}
                    />
                  </td>
                ))}
                {!readOnly && (
                  <td className="px-1 py-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-lg"
                      aria-label={`Remove line ${i + 1}`}
                      onClick={() => remove(i)}
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Phones: one card per line. */}
      <ol className="flex flex-col gap-3 md:hidden" aria-label="Line items">
        {fields.map((f, i) => (
          <li key={f.id} className="border-line bg-surface rounded-lg border p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-fg text-[13px] font-medium">Line {i + 1}</span>
              {!readOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Remove line ${i + 1}`}
                  onClick={() => remove(i)}
                >
                  <Trash2 aria-hidden />
                </Button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {COLUMNS.map((c) => (
                <Field
                  key={c.key}
                  path={`line_items.${i}.${c.key}`}
                  label={c.label}
                  numeric={c.numeric}
                  mono={c.mono}
                  className={c.key === "description" ? "col-span-2" : undefined}
                />
              ))}
            </div>
          </li>
        ))}
      </ol>
      {!readOnly && (
        <Button
          type="button"
          variant="outline"
          className="h-11 self-start lg:h-9"
          onClick={() => append({ ...EMPTY_LINE })}
        >
          <Plus aria-hidden /> Add line
        </Button>
      )}
    </div>
  );
}
