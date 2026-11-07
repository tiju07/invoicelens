"use client";

import { Controller, useFormContext } from "react-hook-form";

import { Checkbox } from "@/components/ui/checkbox";

import { Field } from "./field";
import type { FormInvoice } from "./form-model";
import { LineItems } from "./line-items";
import { useReview } from "./review-context";

function Section({
  title,
  children,
  id,
}: {
  title: string;
  children: React.ReactNode;
  id: string;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="text-base font-semibold">
        {title}
      </h3>
      {children}
    </section>
  );
}

function PartyFields({ who }: { who: "supplier" | "buyer" }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field path={`${who}.name`} label="Name" className="sm:col-span-2" />
      <Field path={`${who}.gstin`} label="GSTIN" mono placeholder="15 characters" />
      <Field path={`${who}.state_code`} label="State code" mono placeholder="e.g. 29" />
      <Field path={`${who}.address`} label="Address" className="sm:col-span-2" />
    </div>
  );
}

export function InvoiceForm() {
  const { control } = useFormContext<FormInvoice>();
  const { readOnly } = useReview();
  return (
    <div className="flex flex-col gap-8">
      <Section title="Supplier" id="sec-supplier">
        <PartyFields who="supplier" />
      </Section>
      <Section title="Buyer" id="sec-buyer">
        <PartyFields who="buyer" />
      </Section>
      <Section title="Invoice" id="sec-invoice">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field path="invoice_number" label="Invoice number" mono />
          <Field path="invoice_date" label="Invoice date" type="date" />
          <Field path="place_of_supply" label="Place of supply" placeholder="29-Karnataka" />
          <div className="flex items-end pb-2">
            <Controller
              control={control}
              name="reverse_charge"
              render={({ field }) => (
                <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                  <Checkbox
                    checked={field.value}
                    disabled={readOnly}
                    onCheckedChange={(v) => field.onChange(v === true)}
                    className="size-5"
                  />
                  Tax payable on reverse charge
                </label>
              )}
            />
          </div>
          <Field
            path="irn"
            label="e-Invoice IRN"
            mono
            className="sm:col-span-2"
            placeholder="64 characters, if the invoice has one"
          />
        </div>
      </Section>
      <Section title="Line items" id="sec-lines">
        <LineItems />
      </Section>
      <Section title="Totals" id="sec-totals">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Field path="total_taxable" label="Taxable value" numeric />
          <Field path="total_cgst" label="CGST" numeric />
          <Field path="total_sgst" label="SGST" numeric />
          <Field path="total_igst" label="IGST" numeric />
          <Field path="total_cess" label="Cess" numeric />
          <Field path="round_off" label="Round-off" numeric />
          <Field
            path="grand_total"
            label="Grand total"
            numeric
            className="col-span-2 lg:col-span-1"
          />
          <Field
            path="amount_in_words"
            label="Amount in words"
            className="col-span-2 lg:col-span-3"
          />
        </div>
      </Section>
    </div>
  );
}
