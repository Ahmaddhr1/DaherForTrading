"use client";

// Two choices for money already paid: back in cash, or kept as a credit.
export default function CashOrCredit({ cash, onChange, title, cashLabel, creditLabel }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium text-gray-700 dark:text-gray-300">{title}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {[
          [true, cashLabel],
          [false, creditLabel],
        ].map(([value, label]) => (
          <label
            key={label}
            className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm ${cash === value ? "border-primary bg-primary/10 font-medium text-gray-900 dark:text-gray-100" : "border-gray-200 text-gray-600 dark:border-gray-800 dark:text-gray-400"}`}
          >
            <input type="radio" name="cash-or-credit" checked={cash === value} onChange={() => onChange(value)} className="h-4 w-4 accent-primary" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
