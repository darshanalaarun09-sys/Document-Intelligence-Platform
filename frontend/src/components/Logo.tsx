import { Sparkles } from 'lucide-react';
import { cn } from '../lib/utils';

export function Logo({ className, showSubtitle = false }: { className?: string; showSubtitle?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-glow">
        <Sparkles className="h-5 w-5" />
      </div>
      <div className="leading-tight">
        <span className="block text-base font-bold tracking-tight text-ink">DocAI</span>
        {showSubtitle && (
          <span className="block text-[10px] font-medium uppercase tracking-wider text-muted">
            Document Intelligence
          </span>
        )}
      </div>
    </div>
  );
}
