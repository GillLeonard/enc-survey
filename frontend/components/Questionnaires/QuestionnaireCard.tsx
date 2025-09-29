"use client";

import { useState } from "react";
import Link from "next/link";

type FormMeta = { 
  formId: number; 
  creator: string; 
  startTime: number; 
  endTime: number; 
  numQuestions: number; 
};

interface QuestionnaireCardProps {
  form: FormMeta;
  contract: any;
  userAddress?: string;
  fhevmInstance?: any;
}

export function QuestionnaireCard({ form, contract, userAddress, fhevmInstance }: QuestionnaireCardProps) {
  const [expanded, setExpanded] = useState(false);

  const formatEpoch = (sec: number): string => {
    if (!sec || sec === 0) return "No limit";
    try {
      const d = new Date(sec * 1000);
      if (Number.isNaN(d.getTime())) return "Unknown";
      return d.toLocaleDateString();
    } catch {
      return "Unknown";
    }
  };

  const getStatus = () => {
    const now = Math.floor(Date.now() / 1000);
    
    if (form.startTime > 0 && form.startTime > now) {
      return { label: "Upcoming", class: "badge-warning" };
    }
    
    if (form.endTime > 0 && form.endTime <= now) {
      return { label: "Ended", class: "badge-danger" };
    }
    
    return { label: "Active", class: "badge-success" };
  };

  const isCreator = () => {
    return userAddress && form.creator && 
           userAddress.toLowerCase() === form.creator.toLowerCase();
  };

  const canRespond = () => {
    const now = Math.floor(Date.now() / 1000);
    const isActive = (form.startTime === 0 || form.startTime <= now) && 
                     (form.endTime === 0 || form.endTime > now);
    return isActive && !isCreator();
  };

  const status = getStatus();

  return (
    <div className="card hover:border-primary-color transition-all">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className="badge badge-primary">
            ID: {form.formId}
          </div>
          <div className={`badge ${status.class}`}>
            {status.label}
          </div>
          {isCreator() && (
            <div className="badge badge-success">
              Your Survey
            </div>
          )}
        </div>
        
        <button
          className="text-sm text-muted hover:text-primary-color"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "▲" : "▼"}
        </button>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <span className="text-muted">Questions:</span>
            <span className="ml-2 font-medium">{form.numQuestions}</span>
          </div>
          <div>
            <span className="text-muted">Creator:</span>
            <span className="ml-2 font-mono text-xs">
              {form.creator.slice(0, 6)}...{form.creator.slice(-4)}
            </span>
          </div>
        </div>

        {expanded && (
          <div className="space-y-2 pt-3 border-t border-border-color">
            <div className="text-sm">
              <span className="text-muted">Start:</span>
              <span className="ml-2">{formatEpoch(form.startTime)}</span>
            </div>
            <div className="text-sm">
              <span className="text-muted">End:</span>
              <span className="ml-2">{formatEpoch(form.endTime)}</span>
            </div>
          </div>
        )}

        <div className="flex gap-2 pt-2">
          {canRespond() ? (
            <Link 
              href={`/questionnaires/${form.formId}/respond`}
              className="btn btn-sm flex-1"
            >
              📝 Respond
            </Link>
          ) : isCreator() ? (
            <Link 
              href={`/questionnaires/${form.formId}/manage`}
              className="btn btn-secondary btn-sm flex-1"
            >
              ⚙️ Manage
            </Link>
          ) : (
            <div className="btn btn-sm flex-1 opacity-50 cursor-not-allowed">
              {status.label === "Ended" ? "📋 Ended" : "🔒 Cannot Respond"}
            </div>
          )}
          
          <Link 
            href={`/questionnaires/view?id=${form.formId}`}
            className="btn btn-secondary btn-sm"
          >
            👁️ View
          </Link>
        </div>
      </div>
    </div>
  );
}
