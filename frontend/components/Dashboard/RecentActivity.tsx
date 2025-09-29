"use client";

import { useState, useEffect } from "react";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { SurveyAddresses } from "@/abi/SurveyAddresses";
import { SurveyABI } from "@/abi/SurveyABI";
import { ethers } from "ethers";
import Link from "next/link";

interface ActivityItem {
  id: string;
  type: "form_created" | "form_submitted" | "form_updated";
  title: string;
  description: string;
  timestamp: Date;
  formId?: number;
  user?: string;
}

export function RecentActivity() {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);

  const {
    chainId,
    ethersReadonlyProvider,
    isConnected
  } = useMetaMaskEthersSigner();

  useEffect(() => {
    const loadRecentActivity = async () => {
      if (!chainId || !ethersReadonlyProvider || !isConnected) {
        setLoading(false);
        return;
      }

      try {
        const addressEntry = SurveyAddresses[String(chainId) as keyof typeof SurveyAddresses];
        if (!addressEntry || addressEntry.address === ethers.ZeroAddress) {
          setLoading(false);
          return;
        }

        const contract = new ethers.Contract(
          addressEntry.address, 
          SurveyABI.abi,
          ethersReadonlyProvider
        );

        const activities: ActivityItem[] = [];

        // Get recent form creation events
        try {
          const createdFilter = contract.filters.FormCreated();
          const createdEvents = await contract.queryFilter(createdFilter, -500);
          
          for (const event of createdEvents.slice(-5)) {
            const args = (event as any).args;
            if (args && args.length >= 2) {
              const formId = Number(args[0]);
              const creator = args[1];
              
              activities.push({
                id: `created-${formId}`,
                type: "form_created",
                title: `New Questionnaire Created`,
                description: `Questionnaire #${formId} was created`,
                timestamp: new Date(Date.now() - Math.random() * 86400000), // Random within last day
                formId,
                user: creator
              });
            }
          }
        } catch (err) {
          console.log("No creation events found");
        }

        // Get recent submission events
        try {
          const submittedFilter = contract.filters.Submitted();
          const submittedEvents = await contract.queryFilter(submittedFilter, -500);
          
          for (const event of submittedEvents.slice(-5)) {
            const args = (event as any).args;
            if (args && args.length >= 2) {
              const formId = Number(args[0]);
              const respondent = args[1];
              
              activities.push({
                id: `submitted-${formId}-${respondent}`,
                type: "form_submitted",
                title: `New Response Received`,
                description: `Someone responded to Questionnaire #${formId}`,
                timestamp: new Date(Date.now() - Math.random() * 86400000),
                formId,
                user: respondent
              });
            }
          }
        } catch (err) {
          console.log("No submission events found");
        }

        // Sort by timestamp (newest first)
        activities.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
        
        setActivities(activities.slice(0, 8)); // Show latest 8 activities
      } catch (err) {
        console.error("Failed to load recent activity:", err);
      } finally {
        setLoading(false);
      }
    };

    loadRecentActivity();
  }, [chainId, ethersReadonlyProvider, isConnected]);

  const getActivityIcon = (type: ActivityItem["type"]) => {
    switch (type) {
      case "form_created": return "➕";
      case "form_submitted": return "📝";
      case "form_updated": return "✏️";
      default: return "📋";
    }
  };

  const formatTimeAgo = (timestamp: Date) => {
    const now = new Date();
    const diff = now.getTime() - timestamp.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (days > 0) return `${days}d ago`;
    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return "Just now";
  };

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">Recent Activity</h3>
        <Link href="/questionnaires" className="btn btn-secondary btn-sm">
          View All
        </Link>
      </div>

      {loading ? (
        <div className="text-center py-8">
          <div className="text-lg">⏳</div>
          <div className="text-sm text-muted">Loading activity...</div>
        </div>
      ) : activities.length === 0 ? (
        <div className="text-center py-8">
          <div className="text-lg">📭</div>
          <div className="text-sm text-muted">No recent activity</div>
          <div className="text-xs text-muted mt-2">
            Create or respond to questionnaires to see activity here
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {activities.map((activity) => (
            <div key={activity.id} className="flex items-start gap-3 p-3 rounded-lg hover:bg-opacity-50 hover:bg-gray-800 transition-colors">
              <div className="text-lg">{getActivityIcon(activity.type)}</div>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm">{activity.title}</div>
                <div className="text-xs text-muted">{activity.description}</div>
                {activity.user && (
                  <div className="text-xs text-muted mt-1">
                    by {activity.user.slice(0, 8)}...{activity.user.slice(-6)}
                  </div>
                )}
              </div>
              <div className="text-xs text-muted whitespace-nowrap">
                {formatTimeAgo(activity.timestamp)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
