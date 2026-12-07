import axios from "axios";
import { IS_DEMO_MODE, demoAxiosAdapter } from "./demoMock";

const API = import.meta.env.VITE_API_URL || "";
const api = axios.create({
  baseURL: `${API}/api/v1`,
  withCredentials: true,
  ...(IS_DEMO_MODE ? { adapter: demoAxiosAdapter } : {}),
});

console.log("API baseURL =", api.defaults.baseURL, IS_DEMO_MODE ? "(DEMO MODE)" : "");

api.interceptors.request.use((config) => {
  const t = localStorage.getItem("ibc_access");
  if (t) {
    config.headers = config.headers ?? {};
    (config.headers as any).Authorization = `Bearer ${t}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const original = err.config as any;
    if (err?.response?.status === 401 && !original.__isRetry) {
      original.__isRetry = true;
      try {
        const r = await axios.post(
          `${API}/api/v1/auth/refresh`,
          null,
          { withCredentials: true }
        );
        const token = (r.data as any)?.access_token;
        if (token) {
          localStorage.setItem("ibc_access", token);
          original.headers = original.headers ?? {};
          original.headers["Authorization"] = `Bearer ${token}`;
          return api.request(original);
        }
      } catch {
      }
    }
    return Promise.reject(err);
  }
);

export default api;
