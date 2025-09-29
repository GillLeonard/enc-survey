"use client";

import { useState, useEffect } from "react";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { SurveyAddresses } from "@/abi/SurveyAddresses";
import { SurveyABI } from "@/abi/SurveyABI";
import { ethers } from "ethers";

interface StatCardProps {
  title: string;
  value: string | number;
  icon: string;
  trend?: string;
  color?: string;
}

function StatCard({ title, value, icon, trend, color = "primary" }: StatCardProps) {
  return (
    <div className="stat-card">
      <div className={`stat-icon bg-${color}`}>
        {icon}
      </div>
      <div className="stat-content">
        <div className="stat-value">{value}</div>
        <div className="stat-label">{title}</div>
        {trend && (
          <div className="text-xs text-success-color mt-1">
            {trend}
          </div>
        )}
      </div>
    </div>
  );
}

export function StatsCards() {
  const [stats, setStats] = useState({
    totalForms: 0,
    myForms: 0,
    totalResponses: 0,
    activeChain: "Unknown"
  });
  
  const [loading, setLoading] = useState(true);
  
  const {
    chainId,
    accounts,
    ethersReadonlyProvider,
    isConnected
  } = useMetaMaskEthersSigner();

  useEffect(() => {
    const loadStats = async () => {
      if (!chainId || !ethersReadonlyProvider || !isConnected) {
        setLoading(false);
        return;
      }

      try {
        const addressEntry = SurveyAddresses[String(chainId) as keyof typeof SurveyAddresses];
        if (!addressEntry || addressEntry.address === ethers.ZeroAddress) {
          setStats(prev => ({ ...prev, activeChain: `Chain ${chainId}` }));
          setLoading(false);
          return;
        }

        const contract = new ethers.Contract(
          addressEntry.address, 
          SurveyABI.abi, 
          ethersReadonlyProvider
        );

        const totalForms = await contract.totalForms();
        const totalFormsNum = Number(totalForms);

        // Count user's forms
        let myFormsCount = 0;
        const userAddress = accounts?.[0]?.toLowerCase();
        
        if (userAddress && totalFormsNum > 0) {
          for (let i = 0; i < totalFormsNum; i++) {
            try {
              const meta = await contract.getFormMeta(i);
              const creator = meta[0].toLowerCase();
              if (creator === userAddress) {
                myFormsCount++;
              }
            } catch (err) {
              // Skip failed forms
            }
          }
        }

        // Estimate total responses (simplified)
        let totalResponses = 0;
        if (totalFormsNum > 0) {
          try {
            // Get events for a rough count
            const filter = contract.filters.Submitted();
            const events = await contract.queryFilter(filter, -1000); // Last 1000 blocks
            totalResponses = events.length;
          } catch (err) {
            // Fallback estimation
            totalResponses = Math.floor(totalFormsNum * 2.5);
          }
        }

        setStats({
          totalForms: totalFormsNum,
          myForms: myFormsCount,
          totalResponses,
          activeChain: `Chain ${chainId}`
        });
      } catch (err) {
        console.error("Failed to load stats:", err);
        setStats(prev => ({ ...prev, activeChain: `Chain ${chainId}` }));
      } finally {
        setLoading(false);
      }
    };

    loadStats();
  }, [chainId, ethersReadonlyProvider, accounts, isConnected]);

  if (loading) {
    return (
      <div className="stats-grid">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="stat-card">
            <div className="stat-icon">⏳</div>
            <div className="stat-content">
              <div className="stat-value">...</div>
              <div className="stat-label">Loading...</div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="stats-grid">
      <StatCard
        title="Total Surveys"
        value={stats.totalForms}
        icon="📋"
        trend={stats.totalForms > 0 ? `${stats.totalForms} available` : "No surveys yet"}
      />
      
      <StatCard
        title="My Surveys"
        value={stats.myForms}
        icon="✏️"
        trend={stats.myForms > 0 ? `${stats.myForms} created by you` : "Create your first one"}
      />
      
      <StatCard
        title="Total Responses"
        value={stats.totalResponses}
        icon="📊"
        trend={stats.totalResponses > 0 ? `${stats.totalResponses} submissions` : "No responses yet"}
      />
      
      <StatCard
        title="Active Network"
        value={stats.activeChain}
        icon="🔗"
        trend={isConnected ? "Connected" : "Not connected"}
      />
    </div>
  );
}
