/// <reference lib="dom" />
import React, { useCallback, useEffect, useRef, useState } from 'react';

interface SessionUser {
  email: string;
  name?: string;
}

declare global {
  interface Window {
    google?: any;
  }
}

const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID as string;

const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // undefined = セッション確認中, null = 未ログイン
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then(res => res.json())
      .then(data => setUser(data.user ?? null))
      .catch(() => setUser(null));
  }, []);

  const handleCredentialResponse = useCallback(async (response: { credential: string }) => {
    try {
      setError(null);
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ idToken: response.credential }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'ログインに失敗しました');
        return;
      }
      setUser(data.user);
    } catch {
      setError('ログインに失敗しました');
    }
  }, []);

  useEffect(() => {
    if (user !== null || !buttonRef.current) return;
    if (!GOOGLE_CLIENT_ID) {
      setError('GOOGLE_CLIENT_IDが設定されていません');
      return;
    }

    const renderButton = () => {
      if (!window.google || !buttonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleCredentialResponse,
      });
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'filled_black',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
      });
    };

    if (window.google) {
      renderButton();
    } else {
      const timer = window.setInterval(() => {
        if (window.google) {
          window.clearInterval(timer);
          renderButton();
        }
      }, 100);
      return () => window.clearInterval(timer);
    }
  }, [user, handleCredentialResponse]);

  if (user === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-dark-bg text-gray-400 text-sm">
        読み込み中...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-dark-bg gap-6 px-4">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-white mb-2">MovieCut</h1>
          <p className="text-gray-400 text-sm">@kekkyoku.com アカウントでログインしてください</p>
        </div>
        <div ref={buttonRef} />
        {error && <p className="text-red-400 text-sm">{error}</p>}
      </div>
    );
  }

  return <>{children}</>;
};

export default AuthGate;
