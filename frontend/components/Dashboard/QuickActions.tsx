"use client";

import Link from "next/link";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";

interface ActionCardProps {
  title: string;
  description: string;
  icon: string;
  href: string;
  disabled?: boolean;
}

function ActionCard({ title, description, icon, href, disabled = false }: ActionCardProps) {
  const Component = disabled ? 'div' : Link;
  
  return (
    <Component 
      href={disabled ? '#' : href}
      className={`card card-compact hover:border-primary-color transition-all ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:shadow-md'
      }`}
    >
      <div className="flex items-start gap-4">
        <div className="text-2xl">{icon}</div>
        <div className="flex-1">
          <h4 className="font-semibold mb-1">{title}</h4>
          <p className="text-sm text-muted">{description}</p>
        </div>
        {!disabled && (
          <div className="text-primary-color">→</div>
        )}
      </div>
    </Component>
  );
}

export function QuickActions() {
  const { isConnected } = useMetaMaskEthersSigner();

  const actions = [
    {
      title: "Create Survey",
      description: "Design a new privacy-preserving survey with FHE",
      icon: "➕",
      href: "/questionnaires/create",
      disabled: !isConnected
    },
    {
      title: "Browse Surveys",
      description: "Explore and respond to available surveys",
      icon: "🔍",
      href: "/questionnaires",
      disabled: false
    },
    {
      title: "Manage My Surveys",
      description: "View and manage surveys you've created",
      icon: "⚙️",
      href: "/questionnaires/manage",
      disabled: !isConnected
    },
    {
      title: "View Analytics",
      description: "Analyze responses and decrypt results",
      icon: "📊",
      href: "/analytics",
      disabled: !isConnected
    },
    {
      title: "Account Settings",
      description: "Configure your profile and preferences",
      icon: "🔧",
      href: "/settings",
      disabled: false
    },
    {
      title: "Help & Documentation",
      description: "Learn about FHE and how to use the platform",
      icon: "❓",
      href: "/help",
      disabled: false
    }
  ];

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">Quick Actions</h3>
        {!isConnected && (
          <div className="badge badge-warning">Connect wallet to unlock all features</div>
        )}
      </div>

      <div className="grid-3">
        {actions.map((action) => (
          <ActionCard
            key={action.title}
            title={action.title}
            description={action.description}
            icon={action.icon}
            href={action.href}
            disabled={action.disabled}
          />
        ))}
      </div>
    </div>
  );
}
