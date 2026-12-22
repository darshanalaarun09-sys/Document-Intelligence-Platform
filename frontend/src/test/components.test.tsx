import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import Login from '../pages/Login';
import Signup from '../pages/Signup';
import Chat from '../pages/Chat';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { ToastProvider } from '../context/ToastContext';
import { ProtectedRoute } from '../components/RouteGuards';
import { api } from '../lib/api';

function wrap(ui: React.ReactNode, initialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>{ui}</AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

describe('Frontend pages & guards', () => {
  it('redirects unauthenticated users from protected routes to login', async () => {
    wrap(
      <Routes>
        <Route path="/login" element={<div>Login Screen</div>} />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <div>Private Dashboard</div>
            </ProtectedRoute>
          }
        />
      </Routes>,
      '/dashboard',
    );
    expect(await screen.findByText('Login Screen')).toBeInTheDocument();
  });

  it('validates login form before calling the API', async () => {
    const spy = vi.spyOn(api.auth, 'login');
    const user = userEvent.setup();
    wrap(<Login />);

    await user.type(screen.getByLabelText(/email address/i), 'invalid');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/valid email/i);
    expect(spy).not.toHaveBeenCalled();
  });

  it('validates signup password strength before calling API', async () => {
    const spy = vi.spyOn(api.auth, 'register');
    const user = userEvent.setup();
    wrap(<Signup />);

    await user.type(screen.getByLabelText(/full name/i), 'Arun Tej');
    await user.type(screen.getByLabelText(/email address/i), 'arun@example.com');
    await user.type(screen.getByLabelText(/password/i), 'weak');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/8 characters/i);
    expect(spy).not.toHaveBeenCalled();
  });

  it('renders grounded chat answer with expandable source citations', async () => {
    const user = userEvent.setup();
    vi.spyOn(api.documents, 'list').mockResolvedValue([
      {
        id: 1,
        filename: 'lecture2.pdf',
        size_bytes: 12000,
        page_count: 20,
        char_count: 6196,
        status: 'ready',
        error: null,
        created_at: new Date().toISOString(),
        chunk_count: 8,
        has_summary: false,
        chat_count: 1,
        quiz_count: 0,
      },
    ]);
    vi.spyOn(api.documents, 'chatHistory').mockResolvedValue([
      {
        id: 1,
        role: 'user',
        content: 'What is HPC?',
        sources: [],
        created_at: new Date().toISOString(),
        found: null,
      },
      {
        id: 2,
        role: 'assistant',
        content: 'HPC combines multiple processors for high performance computing.',
        sources: [
          {
            chunk_id: 10,
            page_start: 9,
            page_end: 11,
            snippet: 'High-performance computing (HPC) aggregates processors.',
            score: 0.53,
          },
        ],
        created_at: new Date().toISOString(),
        found: true,
      },
    ]);

    wrap(<Chat />);
    expect(await screen.findByText(/HPC combines multiple processors/i)).toBeInTheDocument();
    const chip = screen.getByRole('button', { name: /pp\. 9–11 · 53% match/i });
    await user.click(chip);
    expect(await screen.findByText(/aggregates processors/i)).toBeInTheDocument();
  });
});
