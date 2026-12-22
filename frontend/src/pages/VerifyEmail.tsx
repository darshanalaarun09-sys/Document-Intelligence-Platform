import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/Logo';
import { ThemeToggle } from '../components/ThemeToggle';
import { Alert, Button, Card, Spinner } from '../components/ui';

export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { user, refreshUser } = useAuth();
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('Missing verification token.');
      return;
    }
    let cancelled = false;
    api.auth
      .verifyEmail(token)
      .then((res) => {
        if (cancelled) return;
        setStatus('success');
        setMessage(res.message);
        if (user) void refreshUser();
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setMessage(err instanceof ApiError ? err.message : 'Verification failed.');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex items-center justify-between px-6 py-4">
        <Link to="/">
          <Logo />
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md p-8 text-center">
          <h1 className="text-2xl font-bold text-ink">Email verification</h1>
          {status === 'loading' && (
            <div className="mt-6 flex flex-col items-center gap-3 text-sm text-muted">
              <Spinner className="h-6 w-6 text-accent" />
              <span>Verifying your email address...</span>
            </div>
          )}
          {status === 'success' && (
            <div className="mt-5 space-y-4 text-left">
              <Alert tone="success">{message}</Alert>
              <Link to={user ? '/dashboard' : '/login'} className="block">
                <Button className="w-full">{user ? 'Return to dashboard' : 'Sign in'}</Button>
              </Link>
            </div>
          )}
          {status === 'error' && (
            <div className="mt-5 space-y-4 text-left">
              <Alert tone="error">{message}</Alert>
              <Link to="/login" className="block">
                <Button variant="secondary" className="w-full">
                  Go to sign in
                </Button>
              </Link>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
