"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface NavItem {
  id: string;
  label: string;
  href: string;
  icon: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const navSections: NavSection[] = [
  {
    title: "Overview",
    items: [
      { id: "dashboard", label: "Dashboard", href: "/", icon: "📊" },
      { id: "analytics", label: "Analytics", href: "/analytics", icon: "📈" },
    ]
  },
  {
    title: "Surveys",
    items: [
      { id: "browse", label: "Browse", href: "/questionnaires", icon: "📋" },
      { id: "create", label: "Create New", href: "/questionnaires/create", icon: "➕" },
      { id: "manage", label: "My Surveys", href: "/questionnaires/manage", icon: "⚙️" },
    ]
  },
  {
    title: "Account",
    items: [
      { id: "profile", label: "Profile", href: "/profile", icon: "👤" },
      { id: "settings", label: "Settings", href: "/settings", icon: "🔧" },
    ]
  }
];

interface SidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function Sidebar({ isOpen = true, onClose }: SidebarProps) {
  const pathname = usePathname();

  return (
    <div className={`sidebar ${isOpen ? 'open' : ''}`}>
      <div className="brand">
        <div className="brand-icon">🔐</div>
        <span>FHEVM Survey</span>
      </div>

      <nav className="nav">
        {navSections.map((section) => (
          <div key={section.title} className="nav-section">
            <div className="nav-section-title">{section.title}</div>
            {section.items.map((item) => (
              <Link
                key={item.id}
                href={item.href}
                className={`nav-item ${pathname === item.href ? 'active' : ''}`}
                onClick={onClose}
              >
                <span className="nav-icon">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <div className="user-profile">
          <div className="user-avatar">U</div>
          <div className="user-info">
            <div className="user-name">Anonymous User</div>
            <div className="user-status">Connected</div>
          </div>
        </div>
      </div>
    </div>
  );
}
