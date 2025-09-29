"use client";

import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { useFhevm } from "@/fhevm/useFhevm";

interface TopbarProps {
  title: string;
  onMenuClick?: () => void;
}

export function Topbar({ title, onMenuClick }: TopbarProps) {
  const {
    chainId,
    isConnected,
    connect,
    initialMockChains,
  } = useMetaMaskEthersSigner();

  const { instance, status: fheStatus } = useFhevm({
    provider: undefined,
    chainId,
    initialMockChains,
    enabled: isConnected,
  });

  const getConnectionStatus = () => {
    if (!isConnected) return { text: "Disconnected", class: "status-disconnected" };
    if (!instance) return { text: "Loading FHE", class: "status-loading" };
    return { text: "Connected", class: "status-connected" };
  };

  const connectionStatus = getConnectionStatus();

  return (
    <div className="topbar">
      <div className="flex items-center gap-4">
        <button 
          className="btn-secondary btn-sm lg:hidden"
          onClick={onMenuClick}
        >
          ☰
        </button>
        <h1 className="page-title">{title}</h1>
      </div>

      <div className="topbar-actions">
        <div className="flex items-center gap-4">
          <div className="status-indicator">
            <div className={`status-dot ${connectionStatus.class}`}></div>
            <span className="text-sm">{connectionStatus.text}</span>
          </div>
          
          {chainId && (
            <div className="badge badge-primary">
              Chain: {chainId}
            </div>
          )}
          
          <div className="badge badge-success">
            FHE: {instance ? "Ready" : fheStatus}
          </div>

          {!isConnected ? (
            <button className="btn btn-sm" onClick={connect}>
              Connect Wallet
            </button>
          ) : (
            <div className="badge badge-primary">
              Connected
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
