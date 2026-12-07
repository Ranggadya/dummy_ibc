import api from "../lib/http";


export async function login(
  username: string,
  password: string,
  rememberMe: boolean
) {
  const { data } = await api.post("/auth/login", {
    username,
    password,
    rememberMe,
  });
  return data as { access_token: string; user: any; expires_at: string };
}

export async function me() {
  const { data } = await api.get("/auth/me");
  return data as { user: any };
}

export async function refresh() {
  const { data } = await api.post("/auth/refresh");
  return data as { access_token: string; expires_at: string };
}

export async function getIbcUsage() {
  const { data } = await api.get<{ items: any[] }>("/ibc/usage");
  return data;
}

export async function getIbcCleaning() {
  const { data } = await api.get<{ items: any[] }>("/ibc/cleaning");
  return data;
}

