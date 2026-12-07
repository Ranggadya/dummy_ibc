import React, { createContext, useContext, useEffect, useState } from "react";
import { login as apiLogin, refresh, me } from "../lib/api";

type User = { id: string; username: string; role: string; fullName?: string };
type AuthCtx = {
  user: User | null;
  token: string | null;
  signIn: (u: string, p: string, remember: boolean) => Promise<void>;
  signOut: () => void;
};
const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = localStorage.getItem("ibc_access");
    if (t) setToken(t);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const r = await refresh();                       
        setToken(r.access_token);
        localStorage.setItem("ibc_access", r.access_token);   
        const m = await me();
        setUser(m.user);
      } catch {
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const signIn = async (username: string, password: string, remember: boolean) => {
    const r = await apiLogin(username, password, remember);   
    setToken(r.access_token);
    localStorage.setItem("ibc_access", r.access_token);       
    if (remember) localStorage.setItem("ibc_username", username);
    else localStorage.removeItem("ibc_username");

    const m = await me();                
    setUser(m.user);
  };

  const signOut = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem("ibc_access");                    
  };

  if (loading) return <div style={{ padding: 16 }}>Loading…</div>;
  return <Ctx.Provider value={{ user, token, signIn, signOut }}>{children}</Ctx.Provider>;
};
