interface FormFieldProps {
  label: string;
  error?: string | string[] | undefined;
  required?: boolean | undefined;
  children: React.ReactNode;
}

export function FormField({ label, error, required, children }: FormFieldProps) {
  const errorMsg = Array.isArray(error) ? error[0] : error;
  return (
    <div className="mb-4">
      <div className="mb-1 block text-sm font-medium text-gray-700">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </div>
      {children}
      {errorMsg && <p className="mt-1 text-xs text-red-600">{errorMsg}</p>}
    </div>
  );
}
