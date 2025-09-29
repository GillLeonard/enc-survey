"use client";

import { useState, useEffect, useMemo } from "react";
import { ethers } from "ethers";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { useFhevm } from "@/fhevm/useFhevm";
import { SurveyAddresses } from "@/abi/SurveyAddresses";
import { SurveyABI } from "@/abi/SurveyABI";
import { QuestionnaireCard } from "./QuestionnaireCard";

type FormMeta = { 
  formId: number; 
  creator: string; 
  startTime: number; 
  endTime: number; 
  numQuestions: number; 
};

export function QuestionnaireBrowser() {
  const [forms, setForms] = useState<FormMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "active" | "ended">("all");

  const {
    chainId,
    accounts,
    isConnected,
    ethersReadonlyProvider,
  } = useMetaMaskEthersSigner();

  const { instance } = useFhevm({
    provider: undefined,
    chainId,
    initialMockChains: {},
    enabled: isConnected,
  });

  const contract = useMemo(() => {
    if (!chainId || !ethersReadonlyProvider) return undefined;
    const addressEntry = SurveyAddresses[String(chainId) as keyof typeof SurveyAddresses];
    if (!addressEntry || addressEntry.address === ethers.ZeroAddress) return undefined;
    return new ethers.Contract(addressEntry.address, SurveyABI.abi, ethersReadonlyProvider);
  }, [chainId, ethersReadonlyProvider]);

  const loadForms = async () => {
    if (!contract) { 
      setMessage("Contract not found for this network"); 
      setLoading(false);
      return; 
    }
    
    try {
      setMessage("Loading surveys...");
      const total: bigint = await contract.totalForms();
      const n = Number(total);
      const next: FormMeta[] = [];
      
      for (let i = 0; i < n; i++) {
        try {
          const meta = await contract.getFormMeta(i);
          const creator: string = meta[0];
          const startTime: number = Number(meta[1]);
          const endTime: number = Number(meta[2]);
          const numQuestions: number = Number(meta[3]);
          next.push({ formId: i, creator, startTime, endTime, numQuestions });
        } catch (err) {
          console.warn(`Failed to load form ${i}:`, err);
        }
      }
      
      // Newest first
      next.sort((a, b) => b.formId - a.formId);
      setForms(next);
      setMessage(n === 0 ? "No surveys found" : "");
    } catch (err: any) {
      setMessage(`Loading failed: ${err?.message || String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadForms();
  }, [contract]);

  const filteredForms = useMemo(() => {
    let filtered = forms;

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(form => 
        form.formId.toString().includes(searchTerm) ||
        form.creator.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Filter by status
    if (filterStatus !== "all") {
      const now = Math.floor(Date.now() / 1000);
      filtered = filtered.filter(form => {
        if (filterStatus === "active") {
          return (form.startTime === 0 || form.startTime <= now) && 
                 (form.endTime === 0 || form.endTime > now);
        } else if (filterStatus === "ended") {
          return form.endTime !== 0 && form.endTime <= now;
        }
        return true;
      });
    }

    return filtered;
  }, [forms, searchTerm, filterStatus]);

  if (!isConnected) {
    return (
      <div className="card text-center">
        <div className="py-12">
          <div className="text-4xl mb-4">🔗</div>
          <h3 className="text-xl font-semibold mb-2">Connect Your Wallet</h3>
          <p className="text-muted mb-4">
            Connect your MetaMask wallet to browse and respond to surveys
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters and Search */}
      <div className="card">
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <div className="flex-1 max-w-md">
            <input
              type="text"
              placeholder="Search by ID or creator address..."
              className="input"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          
          <div className="flex gap-2">
            <select
              className="select"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
            >
              <option value="all">All Surveys</option>
              <option value="active">Active</option>
              <option value="ended">Ended</option>
            </select>
            
            <button 
              className="btn btn-secondary"
              onClick={loadForms}
              disabled={loading}
            >
              {loading ? "⏳" : "🔄"} Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Status Message */}
      {message && (
        <div className="card card-compact">
          <div className="text-sm text-center">
            📢 {message}
          </div>
        </div>
      )}

      {/* Results Summary */}
      {!loading && (
        <div className="flex items-center justify-between text-sm text-muted">
          <span>
            Showing {filteredForms.length} of {forms.length} surveys
          </span>
          {searchTerm && (
            <button 
              className="text-primary-color hover:underline"
              onClick={() => setSearchTerm("")}
            >
              Clear search
            </button>
          )}
        </div>
      )}

      {/* Survey Grid */}
      {loading ? (
        <div className="grid-2">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card">
              <div className="animate-pulse">
                <div className="h-4 bg-gray-700 rounded mb-2"></div>
                <div className="h-3 bg-gray-700 rounded mb-4 w-3/4"></div>
                <div className="h-8 bg-gray-700 rounded"></div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredForms.length === 0 ? (
        <div className="card text-center">
          <div className="py-12">
            <div className="text-4xl mb-4">📭</div>
            <h3 className="text-xl font-semibold mb-2">
              {searchTerm ? "No matching surveys" : "No surveys found"}
            </h3>
            <p className="text-muted">
              {searchTerm 
                ? "Try adjusting your search terms or filters"
                : "Be the first to create a survey!"
              }
            </p>
          </div>
        </div>
      ) : (
        <div className="grid-2">
          {filteredForms.map((form) => (
            <QuestionnaireCard
              key={form.formId}
              form={form}
              contract={contract}
              userAddress={accounts?.[0]}
              fhevmInstance={instance}
            />
          ))}
        </div>
      )}
    </div>
  );
}
