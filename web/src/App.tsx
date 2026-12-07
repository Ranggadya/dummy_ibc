// src/App.tsx
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import LoginPage from "./pages/Login";
import Dashboard from "./pages/Dashboard";  
import IBCUsage from "./pages/IBCUsage";
import CleaningIBC from "./pages/CleaningIBC";
import Admin from "./pages/User";
import AdminRoute from "./components/AdminRoute";
import Audit from "./pages/Audit";

import MasterProducts from "./pages/MasterProducts";

import type { JSX } from "react";


function Private({ children }: { children: JSX.Element }) {
  const { user } = useAuth();
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<Private><Dashboard /></Private>} />
          <Route path="/dashboard" element={<Private><Dashboard/></Private>} />
          <Route path="/monitor/ibc-usage" element={<Private><IBCUsage/></Private>} />
          <Route path="/monitor/cleaning-ibc" element={<Private><CleaningIBC/></Private>} />
          <Route path="/master/products" element={<Private><MasterProducts/></Private>} />
          <Route path="/master-products" element={<Private><MasterProducts/></Private>} />
          <Route path="/admin" element={<Private><Admin/></Private>} />
           <Route
            path="/Audit"
            element={
              <Private>
                <AdminRoute>
                  <Audit />
                </AdminRoute>
              </Private>
            }
          />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
