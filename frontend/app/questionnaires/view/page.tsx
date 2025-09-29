"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { ethers } from "ethers";
import { AppLayout } from "@/components/Layout/AppLayout";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { SurveyAddresses } from "@/abi/SurveyAddresses";
import { SurveyABI } from "@/abi/SurveyABI";

type FormMeta = {
  formId: number;
  creator: string;
  startTime: number;
  endTime: number;
  numQuestions: number;
};

type QuestionView = {
  qtype: "Single" | "Multiple" | "Text";
  prompt: string;
  options: string[];
};

function mapQType(n: number): QuestionView["qtype"] {
  if (n === 0) return "Single";
  if (n === 1) return "Multiple";
  return "Text";
}

function formatEpoch(sec: number): string {
  if (!sec || sec === 0) return "No limit";
  try {
    const d = new Date(sec * 1000);
    if (Number.isNaN(d.getTime())) return "Unknown";
    return d.toLocaleString();
  } catch {
    return "Unknown";
  }
}

function DetailInner() {
  const params = useSearchParams();
  const router = useRouter();
  const formIdParam = params.get("id");
  const formIdNum = Number(formIdParam);

  const [meta, setMeta] = useState<FormMeta | undefined>(undefined);
  const [questions, setQuestions] = useState<QuestionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string>("");

  const { chainId, accounts, isConnected, ethersReadonlyProvider, connect } = useMetaMaskEthersSigner();

  const contract = useMemo(() => {
    if (!chainId || !ethersReadonlyProvider) return undefined;
    const addressEntry = SurveyAddresses[String(chainId) as keyof typeof SurveyAddresses];
    if (!addressEntry || addressEntry.address === ethers.ZeroAddress) return undefined;
    return new ethers.Contract(addressEntry.address, SurveyABI.abi, ethersReadonlyProvider);
  }, [chainId, ethersReadonlyProvider]);

  useEffect(() => {
    const load = async () => {
      if (!Number.isFinite(formIdNum)) {
        setMessage("Invalid form id");
        setLoading(false);
        return;
      }
      if (!contract) {
        setMessage("Contract not found for this network");
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        setMessage("Loading survey details...");

        const m = await contract.getFormMeta(formIdNum);
        const creator: string = m[0];
        const startTime: number = Number(m[1]);
        const endTime: number = Number(m[2]);
        const numQuestions: number = Number(m[3]);

        setMeta({ formId: formIdNum, creator, startTime, endTime, numQuestions });

        const qps: Promise<QuestionView>[] = [];
        for (let i = 0; i < numQuestions; i++) {
          qps.push(
            contract.getQuestion(formIdNum, i).then((q: any) => {
              const qtype: QuestionView["qtype"] = mapQType(Number(q[0]));
              const prompt: string = q[1];
              const options: string[] = (q[2] || []).map((s: any) => String(s));
              return { qtype, prompt, options } as QuestionView;
            })
          );
        }
        const qs = await Promise.all(qps);
        setQuestions(qs);
        setMessage("");
      } catch (err: any) {
        setMessage(err?.reason || err?.message || String(err));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [contract, formIdNum]);

  const nowSec = Math.floor(Date.now() / 1000);
  const isCreator = (addr?: string) => !!addr && !!meta?.creator && addr.toLowerCase() === meta.creator.toLowerCase();
  const isActive = !!meta && (meta.startTime === 0 || meta.startTime <= nowSec) && (meta.endTime === 0 || meta.endTime > nowSec);
  const status = !meta
    ? { label: "", className: "" }
    : meta.startTime > 0 && meta.startTime > nowSec
      ? { label: "Upcoming", className: "badge-warning" }
      : meta.endTime > 0 && meta.endTime <= nowSec
        ? { label: "Ended", className: "badge-danger" }
        : { label: "Active", className: "badge-success" };

  return (
    <>
      {!isConnected ? (
        <div className="card text-center">
          <div className="py-12">
            <div className="text-4xl mb-4">🔗</div>
            <h3 className="text-xl font-semibold mb-2">Connect Your Wallet</h3>
            <p className="text-muted mb-4">Connect MetaMask to view survey details</p>
            <button className="btn btn-primary" onClick={connect}>Connect</button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <Link href="/questionnaires" className="btn btn-secondary">← Back</Link>
            {meta && (
              <div className="flex items-center gap-2">
                <div className="badge badge-primary">ID: {meta.formId}</div>
                {status.label && <div className={`badge ${status.className}`}>{status.label}</div>}
              </div>
            )}
          </div>

          {message && (
            <div className="card card-compact">
              <div className="text-sm text-center">📢 {message}</div>
            </div>
          )}

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Overview</h3>
            </div>
            <div className="space-y-3">
              {loading && <div className="text-muted">Loading...</div>}
              {!loading && !meta && (
                <div className="text-danger">Form not found.</div>
              )}
              {meta && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="text-muted">Creator</div>
                    <div className="font-mono text-sm">{meta.creator}</div>
                  </div>
                  <div>
                    <div className="text-muted">Time Window</div>
                    <div>{formatEpoch(meta.startTime)} → {formatEpoch(meta.endTime)}</div>
                  </div>
                  <div>
                    <div className="text-muted">Questions</div>
                    <div>{meta.numQuestions}</div>
                  </div>
                  <div className="flex items-end gap-2">
                    {isCreator(accounts?.[0]) ? (
                      <Link href={`/questionnaires/${meta.formId}/manage`} className="btn btn-secondary">⚙️ Manage</Link>
                    ) : (
                      <button className="btn" disabled={!isActive}>📝 Respond</button>
                    )}
                    {!isCreator(accounts?.[0]) && (
                      <Link href={`/questionnaires/${meta.formId}/respond`} className={`btn ${isActive ? "" : "opacity-50 cursor-not-allowed"}`} aria-disabled={!isActive}>
                        Go to Respond
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {meta && (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Questions</h3>
              </div>
              <div className="space-y-4">
                {questions.length === 0 ? (
                  <div className="text-muted">No questions found.</div>
                ) : (
                  questions.map((q, idx) => (
                    <div key={idx} className="border border-border-color rounded p-4">
                      <div className="flex items-center justify-between mb-2">
                        <div className="font-semibold">Q{idx + 1}. {q.prompt}</div>
                        <div className="badge">{q.qtype}</div>
                      </div>
                      {q.qtype === "Text" ? (
                        <div className="text-sm text-muted">Text responses are stored as hashes on-chain. Counts are encrypted.</div>
                      ) : (
                        <ul className="list-disc pl-6 space-y-1">
                          {q.options.map((opt, oi) => (
                            <li key={oi} className="text-sm">{opt}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}

export default function QuestionnaireDetailStaticViewPage() {
  return (
    <AppLayout title="Survey">
      <Suspense fallback={<div className="card"><div className="p-4 text-muted">Loading...</div></div>}>
        <DetailInner />
      </Suspense>
    </AppLayout>
  );
}


