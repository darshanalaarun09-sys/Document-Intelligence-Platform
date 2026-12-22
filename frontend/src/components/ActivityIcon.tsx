import {
  FileText,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquare,
  Sparkles,
  Trash2,
  Trophy,
  UserCog,
  ClipboardList,
} from 'lucide-react';
import { cn } from '../lib/utils';

export function ActivityIcon({ type, className }: { type: string; className?: string }) {
  const base = cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border', className);
  switch (type) {
    case 'upload':
      return (
        <div className={cn(base, 'border-sky-500/30 bg-sky-500/15 text-sky-400')}>
          <FileText className="h-4 w-4" />
        </div>
      );
    case 'delete':
      return (
        <div className={cn(base, 'border-rose-500/30 bg-rose-500/15 text-rose-400')}>
          <Trash2 className="h-4 w-4" />
        </div>
      );
    case 'chat_question':
      return (
        <div className={cn(base, 'border-violet-500/30 bg-violet-500/15 text-violet-400')}>
          <MessageSquare className="h-4 w-4" />
        </div>
      );
    case 'summary':
      return (
        <div className={cn(base, 'border-fuchsia-500/30 bg-fuchsia-500/15 text-fuchsia-400')}>
          <Sparkles className="h-4 w-4" />
        </div>
      );
    case 'quiz_generated':
      return (
        <div className={cn(base, 'border-indigo-500/30 bg-indigo-500/15 text-indigo-400')}>
          <ClipboardList className="h-4 w-4" />
        </div>
      );
    case 'quiz_completed':
      return (
        <div className={cn(base, 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400')}>
          <Trophy className="h-4 w-4" />
        </div>
      );
    case 'password_change':
      return (
        <div className={cn(base, 'border-amber-500/30 bg-amber-500/15 text-amber-400')}>
          <KeyRound className="h-4 w-4" />
        </div>
      );
    case 'profile_update':
      return (
        <div className={cn(base, 'border-cyan-500/30 bg-cyan-500/15 text-cyan-400')}>
          <UserCog className="h-4 w-4" />
        </div>
      );
    case 'sign_out':
      return (
        <div className={cn(base, 'border-line bg-elevated text-muted')}>
          <LogOut className="h-4 w-4" />
        </div>
      );
    default:
      return (
        <div className={cn(base, 'border-violet-500/25 bg-accent-soft text-accent-ink')}>
          <LogIn className="h-4 w-4" />
        </div>
      );
  }
}
