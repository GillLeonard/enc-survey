"use client";

import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

interface AppLayoutProps {
  children: React.ReactNode;
  title: string;
}

export function AppLayout({ children, title }: AppLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="app-shell">
      <Sidebar 
        isOpen={sidebarOpen} 
        onClose={() => setSidebarOpen(false)} 
      />
      
      <div className="main-content">
        <Topbar 
          title={title}
          onMenuClick={() => setSidebarOpen(!sidebarOpen)}
        />
        
        <div className="content">
          <div className="content-panel">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
