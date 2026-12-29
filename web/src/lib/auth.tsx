"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { api, TOKEN_STORAGE_KEY, type AuthUser } from "@/lib/api";

interface AuthContextValue {
  user: AuthUser | null;
  ready: boolean;
  loginOwner: (username: string, password: string) => Promise<AuthUser>;
  loginTenant: (roomNumber: string, phone: string) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem(TOKEN_STORAGE_KEY)
        : null;

    if (!token) {
      Promise.resolve().then(() => {
        if (active) setReady(true);
      });
      return () => {
        active = false;
      };
    }

    api
      .getMe()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        }
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setReady(true);
      });

    return () => {
      active = false;
    };
  }, []);

  const loginOwner = useCallback(async (username: string, password: string) => {
    const res = await api.ownerLogin(username, password);
    window.localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const loginTenant = useCallback(async (roomNumber: string, phone: string) => {
    const res = await api.tenantLogin(roomNumber, phone);
    window.localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, ready, loginOwner, loginTenant, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
