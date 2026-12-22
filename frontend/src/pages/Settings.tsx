import React, { useEffect, useState } from 'react';
import { CheckCircle2, Monitor, Moon, Sun, AlertTriangle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme, type ThemePreference } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { api, ApiError, type Usage } from '../lib/api';
import { formatBytes, formatDateTime, validateName, validatePassword } from '../lib/utils';
import { Alert, Badge, Button, Card, Input, PageHeader } from '../components/ui';

const APPEARANCE_OPTIONS: Array<{ value: ThemePreference; label: string; icon: typeof Moon }> = [
  { value: 'dark', label: 'Dark purple', icon: Moon },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
];

export default function Settings() {
  const { user, refreshUser, applyAuthToken } = useAuth();
  const { theme, setTheme } = useTheme();
  const { success, error: toastError } = useToast();

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [resending, setResending] = useState(false);
  const [usage, setUsage] = useState<Usage | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [changingPw, setChangingPw] = useState(false);

  useEffect(() => {
    setFullName(user?.full_name ?? '');
  }, [user?.full_name]);

  useEffect(() => {
    api.auth
      .usage()
      .then(setUsage)
      .catch(() => {});
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateName(fullName);
    if (err) {
      toastError(err);
      return;
    }
    setSavingProfile(true);
    try {
      await api.auth.updateMe(fullName.trim());
      await refreshUser();
      success('Profile updated.');
    } catch (ex) {
      toastError(ex instanceof ApiError ? ex.message : 'Could not update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      const res = await api.auth.resendVerification();
      success(res.message);
    } catch (ex) {
      toastError(ex instanceof ApiError ? ex.message : 'Could not send verification email.');
    } finally {
      setResending(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (!currentPassword) return setPwError('Enter your current password.');
    const err = validatePassword(newPassword);
    if (err) return setPwError(err);

    setChangingPw(true);
    try {
      const res = await api.auth.changePassword(currentPassword, newPassword);
      applyAuthToken(res);
      setCurrentPassword('');
      setNewPassword('');
      success('Password updated. Earlier sessions were revoked.');
    } catch (ex) {
      setPwError(ex instanceof ApiError ? ex.message : 'Could not change password.');
    } finally {
      setChangingPw(false);
    }
  };

  const docPct = usage ? Math.min(100, Math.round((usage.documents_used / usage.documents_limit) * 100)) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile & Settings"
        subtitle="Manage your account, appearance and storage."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile */}
        <Card className="p-6">
          <h2 className="text-base font-semibold text-ink">Profile</h2>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <Input
              id="settings-name"
              label="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
            <div>
              <p className="mb-1 text-xs font-medium text-muted">Email</p>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink">{user?.email}</span>
                {user?.email_verified ? (
                  <Badge tone="success">
                    <CheckCircle2 className="h-3 w-3" /> Verified
                  </Badge>
                ) : (
                  <Badge tone="warning">
                    <AlertTriangle className="h-3 w-3" /> Not verified
                  </Badge>
                )}
              </div>
              {!user?.email_verified && (
                <button
                  type="button"
                  disabled={resending}
                  onClick={() => void handleResend()}
                  className="mt-2 text-xs font-medium text-accent-ink hover:underline disabled:opacity-60"
                >
                  {resending ? 'Sending...' : 'Resend verification email'}
                </button>
              )}
            </div>
            {user && (
              <p className="text-xs text-muted">Member since {formatDateTime(user.created_at)}</p>
            )}
            <Button type="submit" loading={savingProfile}>
              Save changes
            </Button>
          </form>
        </Card>

        {/* Appearance */}
        <Card className="p-6">
          <h2 className="text-base font-semibold text-ink">Appearance</h2>
          <p className="mt-1 text-xs text-muted">Choose how DocAI looks on this device.</p>
          <div className="mt-5 grid grid-cols-3 gap-3">
            {APPEARANCE_OPTIONS.map(({ value, label, icon: Icon }) => {
              const active = theme === value;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTheme(value)}
                  className={`flex flex-col items-center gap-2 rounded-xl border px-3 py-4 text-xs font-medium transition ${
                    active
                      ? 'border-accent bg-accent-soft text-accent-ink ring-1 ring-violet-500/40'
                      : 'border-line bg-elevated/60 text-muted hover:border-violet-500/40 hover:text-ink'
                  }`}
                >
                  <Icon className="h-5 w-5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Storage & usage */}
        <Card className="p-6">
          <h2 className="text-base font-semibold text-ink">Storage &amp; usage</h2>
          {usage ? (
            <div className="mt-4 space-y-5">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="text-muted">Documents</span>
                  <span className="font-semibold text-ink">
                    {usage.documents_used} / {usage.documents_limit}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-elevated">
                  <div
                    style={{ width: `${docPct}%` }}
                    className="h-full rounded-full bg-gradient-to-r from-violet-600 to-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl border border-line bg-elevated/50 p-3.5">
                  <p className="text-xs text-muted">Stored PDFs</p>
                  <p className="mt-1 font-semibold text-ink">{formatBytes(usage.storage_bytes)}</p>
                </div>
                <div className="rounded-xl border border-line bg-elevated/50 p-3.5">
                  <p className="text-xs text-muted">Max upload</p>
                  <p className="mt-1 font-semibold text-ink">{usage.max_upload_mb} MB</p>
                </div>
                <div className="rounded-xl border border-line bg-elevated/50 p-3.5">
                  <p className="text-xs text-muted">Summaries</p>
                  <p className="mt-1 font-semibold text-ink">{usage.summaries_count}</p>
                </div>
                <div className="rounded-xl border border-line bg-elevated/50 p-3.5">
                  <p className="text-xs text-muted">Quizzes</p>
                  <p className="mt-1 font-semibold text-ink">{usage.quizzes_count}</p>
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">Loading usage...</p>
          )}
        </Card>

        {/* Change password */}
        <Card className="p-6">
          <h2 className="text-base font-semibold text-ink">Change password</h2>
          <p className="mt-1 text-xs text-muted">
            Changing your password immediately signs out all other devices.
          </p>
          {pwError && (
            <Alert tone="error" className="mt-4">
              {pwError}
            </Alert>
          )}
          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            <Input
              id="current-password"
              label="Current password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <Input
              id="new-password"
              label="New password"
              type="password"
              placeholder="At least 8 chars, letter + digit"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <Button type="submit" loading={changingPw}>
              Update password
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
