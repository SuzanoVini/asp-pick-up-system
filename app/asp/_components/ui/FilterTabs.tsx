interface FilterTabsProps<T extends string> {
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
  labels?: Record<string, string>;
}

export function FilterTabs<T extends string>({
  options,
  value,
  onChange,
  labels,
}: FilterTabsProps<T>) {
  return options.map((option) => (
    <button
      key={option}
      type="button"
      aria-pressed={value === option}
      onClick={() => onChange(option)}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${
        value === option
          ? 'bg-[var(--color-primary)] text-white'
          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
      }`}
    >
      {labels?.[option] ?? option.charAt(0).toUpperCase() + option.slice(1)}
    </button>
  ));
}
