import { ChevronDown } from 'lucide-react';
import type { DocumentItem } from '../lib/api';

export function DocSelect({
  documents,
  value,
  onChange,
  label = 'Document',
  disabled = false,
}: {
  documents: DocumentItem[];
  value: number | '';
  onChange: (docId: number | '') => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <div className="w-full">
      {label && <label className="mb-1.5 block text-xs font-medium text-muted">{label}</label>}
      <div className="relative">
        <select
          aria-label={label}
          disabled={disabled || documents.length === 0}
          value={value}
          onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}
          className="w-full appearance-none rounded-xl border border-line bg-elevated px-3.5 py-2.5 pr-10 text-sm text-ink transition focus:border-accent focus:outline-none disabled:opacity-55"
        >
          {documents.length === 0 && <option value="">No ready documents available</option>}
          {documents.map((doc) => (
            <option key={doc.id} value={doc.id}>
              {doc.filename} ({doc.page_count} p.)
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      </div>
    </div>
  );
}
