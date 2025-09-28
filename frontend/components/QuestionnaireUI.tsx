"use client";

import { useState, useMemo, useEffect } from "react";
import { ethers } from "ethers";
import { useInMemoryStorage } from "@/hooks/useInMemoryStorage";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { useFhevm } from "@/fhevm/useFhevm";
import { FhevmDecryptionSignature } from "@/fhevm/FhevmDecryptionSignature";
import { QuestionnaireAddresses } from "@/abi/QuestionnaireAddresses";
import { QuestionnaireABI } from "@/abi/QuestionnaireABI";

type OptionInput = { text: string };
type QuestionInput = { type: "Single" | "Multiple" | "Text"; prompt: string; options: OptionInput[] };

// Validation function
function validateQuestionsBeforeCreate(questions: QuestionInput[]): string | null {
  if (!questions || questions.length === 0) return "Please add at least one question";
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q.prompt || q.prompt.trim().length === 0) {
      return `Question ${i + 1} is missing a title`;
    }
    if (q.type !== "Text") {
      const opts = (q.options || []).map((o) => (o.text || "").trim());
      if (opts.length < 2) {
        return `Question ${i + 1} needs at least 2 options`;
      }
      for (let j = 0; j < opts.length; j++) {
        if (!opts[j]) return `Question ${i + 1}, option ${j + 1} is empty`;
      }
    }
  }
  return null;
}

// Parse datetime-local input to epoch timestamp
function parseDateTimeToEpoch(input: string): number {
  if (!input || input.trim().length === 0) return 0;
  const ms = Date.parse(input);
  if (Number.isNaN(ms)) return 0;
  return Math.floor(ms / 1000);
}

// Component for displaying text question hashes
function TextHashItem({ contract, formId, qi, respondent }: { contract: any; formId: number; qi: number; respondent: string }) {
  const [hash, setHash] = useState<string>("");
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        if (!contract) return;
        const h = await contract.textAnswerHash(formId, qi, respondent);
        if (mounted) setHash(h as string);
      } catch {}
    })();
    return () => { mounted = false; };
  }, [contract, formId, qi, respondent]);
  return (
    <div className="text-xs">
      <span className="mono">Text #{qi} Hash: {hash && hash !== ethers.ZeroHash ? `${hash.slice(0, 10)}...` : "None"}</span>
    </div>
  );
}

export function QuestionnaireUI() {
  const { storage } = useInMemoryStorage();
  const {
    provider,
    chainId,
    accounts,
    isConnected,
    connect,
    ethersSigner,
    ethersReadonlyProvider,
    initialMockChains,
  } = useMetaMaskEthersSigner();

  const { instance, status: fheStatus } = useFhevm({
    provider,
    chainId,
    initialMockChains,
    enabled: true,
  });

  // Form builder state
  const [questions, setQuestions] = useState<QuestionInput[]>([]);
  const [startTimeInput, setStartTimeInput] = useState<string>("");
  const [endTimeInput, setEndTimeInput] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [submittedFormsForUser, setSubmittedFormsForUser] = useState<number[]>([]);

  // Contract instances
  const contract = useMemo(() => {
    if (!chainId || !ethersReadonlyProvider) return undefined;
    const addressEntry = QuestionnaireAddresses[String(chainId) as keyof typeof QuestionnaireAddresses];
    if (!addressEntry || addressEntry.address === ethers.ZeroAddress) return undefined;
    return new ethers.Contract(addressEntry.address, QuestionnaireABI.abi, ethersReadonlyProvider);
  }, [chainId, ethersReadonlyProvider]);

  const contractForWrite = useMemo(() => {
    if (!chainId || !ethersSigner) return undefined;
    const addressEntry = QuestionnaireAddresses[String(chainId) as keyof typeof QuestionnaireAddresses];
    if (!addressEntry || addressEntry.address === ethers.ZeroAddress) return undefined;
    return new ethers.Contract(addressEntry.address, QuestionnaireABI.abi, ethersSigner);
  }, [chainId, ethersSigner]);

  const address = useMemo<`0x${string}` | undefined>(() => {
    if (!chainId) return undefined;
    const entry = QuestionnaireAddresses[String(chainId) as keyof typeof QuestionnaireAddresses];
    return entry?.address as `0x${string}` | undefined;
  }, [chainId]);

  // Form list state
  type FormMeta = { formId: number; creator: string; startTime: number; endTime: number; numQuestions: number };
  type QuestionView = { qtype: "Single" | "Multiple" | "Text"; prompt: string; options: string[] };
  const [forms, setForms] = useState<FormMeta[]>([]);
  const [expandedForms, setExpandedForms] = useState<number[]>([]);
  const [questionsByForm, setQuestionsByForm] = useState<Record<number, QuestionView[]>>({});
  const [respondentsByForm, setRespondentsByForm] = useState<Record<number, string[]>>({});
  const [decryptedCounts, setDecryptedCounts] = useState<Record<string, string>>({});
  const [decryptedTextCounts, setDecryptedTextCounts] = useState<Record<string, string>>({});

  // Answer state
  type AnswerPerQuestion = { selectedOptionIndexes: number[]; text: string };
  type FormAnswers = { byQuestion: Record<number, AnswerPerQuestion> };
  const [answersByForm, setAnswersByForm] = useState<Record<number, FormAnswers>>({});

  // Utility functions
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

  function mapQType(n: number): QuestionView["qtype"] {
    if (n === 0) return "Single";
    if (n === 1) return "Multiple";
    return "Text";
  }

  const loadForms = async () => {
    if (!contract) { setMessage("Contract not found"); return; }
    try {
      setMessage("Loading questionnaires...");
      const total: bigint = await contract.totalForms();
      const n = Number(total);
      const next: FormMeta[] = [];
      for (let i = 0; i < n; i++) {
        const meta = await contract.getFormMeta(i);
        const creator: string = meta[0];
        const startTime: number = Number(meta[1]);
        const endTime: number = Number(meta[2]);
        const numQuestions: number = Number(meta[3]);
        next.push({ formId: i, creator, startTime, endTime, numQuestions });
      }
      // Newest first
      next.sort((a, b) => b.formId - a.formId);
      setForms(next);
      setMessage(`Loaded ${n} questionnaire${n !== 1 ? 's' : ''}`);
    } catch (err: any) {
      setMessage(`Loading failed: ${err?.message || String(err)}`);
    }
  };

  const loadRespondents = async (formId: number): Promise<string[]> => {
    if (!contract) return [];
    try {
      const filter = (contract.filters as any).Submitted(formId, null);
      const events = await contract.queryFilter(filter, 0);
      const addrs: string[] = [];
      for (const ev of events) {
        const args: any = (ev as any).args;
        if (args && args.length >= 2) {
          addrs.push(args[1] as string);
        }
      }
      const uniq = Array.from(new Set(addrs.map((a) => a.toLowerCase())));
      setRespondentsByForm((prev) => ({ ...prev, [formId]: uniq }));
      return uniq;
    } catch (err: any) {
      setMessage(`Failed to load respondents: ${err?.message || String(err)}`);
      return [];
    }
  };

  const toggleExpandForm = async (formId: number, numQuestions: number) => {
    const isExpanded = expandedForms.includes(formId);
    if (isExpanded) {
      setExpandedForms((prev) => prev.filter((x) => x !== formId));
      return;
    }

    if (!questionsByForm[formId]) {
      if (!contract) { setMessage("Contract not found"); return; }
      try {
        setMessage(`Loading questionnaire #${formId} questions...`);
        const qList: QuestionView[] = [];
        for (let qi = 0; qi < numQuestions; qi++) {
          const q = await contract.getQuestion(formId, qi);
          const qtype: number = Number(q[0]);
          const prompt: string = q[1];
          const options: string[] = q[2];
          qList.push({ qtype: mapQType(qtype), prompt, options });
        }
        setQuestionsByForm((prev) => ({ ...prev, [formId]: qList }));
        setAnswersByForm((prev) => (prev[formId] ? prev : { ...prev, [formId]: { byQuestion: {} } }));
        
        const list = await loadRespondents(formId);
        const me = (accounts && accounts[0]) ? accounts[0].toLowerCase() : undefined;
        if (me && list.some((a) => a.toLowerCase() === me)) {
          setSubmittedFormsForUser((prev) => prev.includes(formId) ? prev : [...prev, formId]);
        }
      } catch (err: any) {
        setMessage(`Failed to load questions: ${err?.message || String(err)}`);
        return;
      }
    }
    setExpandedForms((prev) => [...prev, formId]);
  };

  // Answer management functions
  function getAnswer(formId: number, qi: number): AnswerPerQuestion {
    const f = answersByForm[formId];
    if (!f) return { selectedOptionIndexes: [], text: "" };
    return f.byQuestion[qi] || { selectedOptionIndexes: [], text: "" };
  }

  function setSingleSelection(formId: number, qi: number, oi: number) {
    setAnswersByForm((prev) => {
      const f = prev[formId] || { byQuestion: {} };
      const q = f.byQuestion[qi] || { selectedOptionIndexes: [], text: "" };
      const next: AnswerPerQuestion = { ...q, selectedOptionIndexes: [oi] };
      return { ...prev, [formId]: { byQuestion: { ...f.byQuestion, [qi]: next } } };
    });
  }

  function toggleMultiSelection(formId: number, qi: number, oi: number) {
    setAnswersByForm((prev) => {
      const f = prev[formId] || { byQuestion: {} };
      const q = f.byQuestion[qi] || { selectedOptionIndexes: [], text: "" };
      const set = new Set(q.selectedOptionIndexes);
      if (set.has(oi)) set.delete(oi); else set.add(oi);
      const next: AnswerPerQuestion = { ...q, selectedOptionIndexes: Array.from(set).sort((a,b)=>a-b) };
      return { ...prev, [formId]: { byQuestion: { ...f.byQuestion, [qi]: next } } };
    });
  }

  function setTextAnswer(formId: number, qi: number, text: string) {
    setAnswersByForm((prev) => {
      const f = prev[formId] || { byQuestion: {} };
      const q = f.byQuestion[qi] || { selectedOptionIndexes: [], text: "" };
      const next: AnswerPerQuestion = { ...q, text };
      return { ...prev, [formId]: { byQuestion: { ...f.byQuestion, [qi]: next } } };
    });
  }

  // Form submission
  const submitFormAnswers = async (formId: number) => {
    if (!address || !contractForWrite || !instance || !ethersSigner) { 
      setMessage("Missing required environment"); 
      return; 
    }
    try {
      const meta = await contractForWrite.getFormMeta(formId);
      const numQuestions = Number(meta[3]);

      const optionIndexesPerQuestion: number[][] = [];
      const encryptedOnesPerQuestion: any[][] = [];
      const inputProofsPerQuestion: any[][] = [];
      const textAnswerHashes: any[] = [];

      const encryptOne = async () => {
    const input = instance.createEncryptedInput(address, await ethersSigner.getAddress());
    input.add32(1);
    const enc = await input.encrypt();
        return enc;
      };

      for (let qi = 0; qi < numQuestions; qi++) {
        const qv = questionsByForm[formId]?.[qi];
        const ans = getAnswer(formId, qi);
        if (!qv) {
          optionIndexesPerQuestion.push([]);
          encryptedOnesPerQuestion.push([]);
          inputProofsPerQuestion.push([]);
          textAnswerHashes.push(ethers.ZeroHash);
          continue;
        }

        if (qv.qtype === "Text") {
          const t = (ans.text || "").trim();
          if (t.length > 0) {
            const h = ethers.id(t);
            const enc = await encryptOne();
            optionIndexesPerQuestion.push([]);
            encryptedOnesPerQuestion.push([enc.handles[0] as any]);
            inputProofsPerQuestion.push([enc.inputProof as any]);
            textAnswerHashes.push(h);
      } else {
        optionIndexesPerQuestion.push([]);
        encryptedOnesPerQuestion.push([]);
        inputProofsPerQuestion.push([]);
            textAnswerHashes.push(ethers.ZeroHash);
          }
        } else {
          const sel = ans.selectedOptionIndexes || [];
          const encHandles: any[] = [];
          const encProofs: any[] = [];
          for (const oi of sel) {
            const enc = await encryptOne();
            encHandles.push(enc.handles[0] as any);
            encProofs.push(enc.inputProof as any);
          }
          optionIndexesPerQuestion.push(sel);
          encryptedOnesPerQuestion.push(encHandles);
          inputProofsPerQuestion.push(encProofs);
        textAnswerHashes.push(ethers.ZeroHash);
      }
    }

      setMessage("Submitting questionnaire...");
    const tx = await contractForWrite.submit(
        formId,
      optionIndexesPerQuestion,
      encryptedOnesPerQuestion as any,
      inputProofsPerQuestion as any,
      textAnswerHashes as any
    );
    await tx.wait();
      setMessage("Submission completed successfully!");
      
      setAnswersByForm((prev) => ({ ...prev, [formId]: { byQuestion: {} } }));
      setSubmittedFormsForUser((prev) => (prev.includes(formId) ? prev : [...prev, formId]));
      await loadRespondents(formId);
    } catch (err: any) {
      setMessage(`Submission failed: ${err?.message || String(err)}`);
    }
  };

  // Decryption functions
  const decryptOptionCountFor = async (formId: number, qi: number, oi: number) => {
    if (!address || !contract || !instance || !ethersSigner) return;
    try {
      const handle = await contract.getOptionCount(formId, qi, oi);
      if (handle === ethers.ZeroHash) { setMessage("No votes yet"); return; }
      const sig = await FhevmDecryptionSignature.loadOrSign(instance, [address], ethersSigner, storage);
      if (!sig) { setMessage("Unable to generate decryption authorization"); return; }
      const res = await instance.userDecrypt(
        [{ handle, contractAddress: address }],
        sig.privateKey, sig.publicKey, sig.signature, sig.contractAddresses,
        sig.userAddress, sig.startTimestamp, sig.durationDays
      );
      const key = `${formId}-${qi}-${oi}`;
      setDecryptedCounts((prev) => ({ ...prev, [key]: String(res[handle]) }));
    } catch (err: any) {
      setMessage(`Decryption failed: ${err?.message || String(err)}`);
    }
  };

  const decryptTextCountFor = async (formId: number, qi: number) => {
    if (!address || !contract || !instance || !ethersSigner) return;
    try {
      const handle = await contract.getTextResponsesCount(formId, qi);
      if (handle === ethers.ZeroHash) { setMessage("No text submissions yet"); return; }
      const sig = await FhevmDecryptionSignature.loadOrSign(instance, [address], ethersSigner, storage);
      if (!sig) { setMessage("Unable to generate decryption authorization"); return; }
      const res = await instance.userDecrypt(
        [{ handle, contractAddress: address }],
        sig.privateKey, sig.publicKey, sig.signature, sig.contractAddresses,
        sig.userAddress, sig.startTimestamp, sig.durationDays
      );
      const key = `${formId}-${qi}`;
      setDecryptedTextCounts((prev) => ({ ...prev, [key]: String(res[handle]) }));
    } catch (err: any) {
      setMessage(`Decryption failed: ${err?.message || String(err)}`);
    }
  };

  // Form creation
  const createForm = async () => {
    if (!contractForWrite) return;
    const validationError = validateQuestionsBeforeCreate(questions);
    if (validationError) {
      setMessage(validationError);
      return;
    }

    const qtypes = questions.map((q) => (q.type === "Single" ? 0 : q.type === "Multiple" ? 1 : 2));
    const prompts = questions.map((q) => q.prompt.trim());
    const optionsPerQuestion = questions.map((q) => (q.type === "Text" ? [] : q.options.map((o) => o.text.trim())));

    const startTimeSec = parseDateTimeToEpoch(startTimeInput);
    const endTimeSec = parseDateTimeToEpoch(endTimeInput);
    if (startTimeSec !== 0 && endTimeSec !== 0 && endTimeSec <= startTimeSec) {
      setMessage("End time must be after start time");
      return;
    }

    setMessage("Creating questionnaire...");
    try {
      const tx = await contractForWrite.createForm(startTimeSec, endTimeSec, qtypes, prompts, optionsPerQuestion);
      await tx.wait();
      setMessage("Questionnaire created successfully!");
      setQuestions([]);
      setStartTimeInput("");
      setEndTimeInput("");
    } catch (err: any) {
      setMessage(`Creation failed: ${err?.message || String(err)}`);
    }
  };

  // Helper functions
  const isCreator = (f: FormMeta) => {
    const me = (accounts && accounts[0]) ? accounts[0].toLowerCase() : "";
    return me && f.creator && me === f.creator.toLowerCase();
  };

  const userSubmitted = (formId: number) => submittedFormsForUser.includes(formId);

  const getConnectionStatus = () => {
    if (!isConnected) return { text: "Disconnected", class: "status-disconnected" };
    if (!instance) return { text: "Loading FHE", class: "status-loading" };
    return { text: "Connected", class: "status-connected" };
  };

  const connectionStatus = getConnectionStatus();

  if (!isConnected) {
    return (
      <div className="grid" style={{ placeItems: "center", minHeight: "60vh" }}>
        <div className="card" style={{ textAlign: "center", maxWidth: "400px" }}>
          <h2 className="subtitle" style={{ marginBottom: "1rem" }}>Welcome to FHEVM Questionnaire</h2>
          <p className="text-sm" style={{ marginBottom: "2rem" }}>
            A privacy-preserving questionnaire platform using Fully Homomorphic Encryption
          </p>
          <button className="btn btn-success" onClick={connect}>
            Connect MetaMask Wallet
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="grid" style={{ gap: "2rem" }}>
      {/* Header */}
      <div className="grid" style={{ gap: "1rem" }}>
        <h1 className="title">🔐 FHEVM Questionnaire Platform</h1>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
      <div className="row">
            <div className="status-indicator">
              <div className={`status-dot ${connectionStatus.class}`}></div>
              {connectionStatus.text}
            </div>
            <span className="mono">Chain: {chainId}</span>
            <span className="mono">FHE: {instance ? "Ready" : fheStatus}</span>
          </div>
        </div>
        {message && (
          <div className="card-secondary">
            <div className="text-sm">📢 {message}</div>
          </div>
        )}
      </div>

      {/* Form Builder */}
      <div className="form-section fade-in">
        <h2 className="section-title">📝 Create New Questionnaire</h2>
        <div className="grid" style={{ gap: "1.5rem", marginTop: "1rem" }}>
          
          {/* Add Question Buttons */}
          <div className="row">
            <button
              className="btn btn-secondary"
              onClick={() => setQuestions((prev) => [...prev, { type: "Single", prompt: "", options: [{ text: "Option 1" }] }])}
            >
              ➕ Add Single Choice
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => setQuestions((prev) => [...prev, { type: "Multiple", prompt: "", options: [{ text: "Option 1" }, { text: "Option 2" }] }])}
            >
              ➕ Add Multiple Choice
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => setQuestions((prev) => [...prev, { type: "Text", prompt: "", options: [] }])}
            >
              ➕ Add Text Question
            </button>
          </div>

          {/* Time Settings */}
          <div className="grid-2">
            <div className="col">
              <label className="label">Start Time (Optional)</label>
              <input
                type="datetime-local"
                className="input"
                value={startTimeInput}
                onChange={(e) => setStartTimeInput(e.target.value)}
              />
            </div>
            <div className="col">
              <label className="label">End Time (Optional)</label>
              <input
                type="datetime-local"
                className="input"
                value={endTimeInput}
                onChange={(e) => setEndTimeInput(e.target.value)}
              />
            </div>
          </div>

          {/* Questions List */}
          {questions.length > 0 && (
            <div className="grid">
              <h3 className="section-title">Questions ({questions.length})</h3>
              {questions.map((q, qi) => (
                <div key={qi} className="question-item slide-in">
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: "1rem" }}>
                    <div className="badge badge-primary">Question #{qi + 1}</div>
        <div className="row">
                      <select
                        className="select"
                        value={q.type}
                        onChange={(e) => {
                          const nextType = e.target.value as QuestionInput["type"];
                          setQuestions((prev) => {
                            const copy = [...prev];
                            const current = { ...copy[qi] };
                            current.type = nextType;
                            if (nextType === "Text") {
                              current.options = [];
                            } else if (current.options.length === 0) {
                              current.options = [{ text: "Option 1" }];
                            }
                            copy[qi] = current;
                            return copy;
                          });
                        }}
                      >
                        <option value="Single">Single Choice</option>
                        <option value="Multiple">Multiple Choice</option>
                        <option value="Text">Text Input</option>
                      </select>
                      <button
                        className="btn btn-danger btn-sm"
                        onClick={() => setQuestions((prev) => prev.filter((_, idx) => idx !== qi))}
                      >
                        🗑️ Delete
                      </button>
                    </div>
                  </div>

                  <div className="col">
                    <label className="label">Question Title</label>
                    <input
                      className="input"
                      placeholder="Enter your question here..."
                      value={q.prompt}
                      onChange={(e) =>
                        setQuestions((prev) => {
                          const copy = [...prev];
                          copy[qi] = { ...copy[qi], prompt: e.target.value };
                          return copy;
                        })
                      }
                    />
                  </div>

                  {q.type !== "Text" && (
                    <div className="col">
                      <label className="label">Options</label>
                      <div className="grid">
                        {q.options.map((opt, oi) => (
                          <div key={oi} className="row">
                            <input
                              className="input"
                              placeholder={`Option ${oi + 1}`}
                              value={opt.text}
                              onChange={(e) =>
                                setQuestions((prev) => {
                                  const copy = [...prev];
                                  const qcopy = { ...copy[qi], options: [...copy[qi].options] };
                                  qcopy.options[oi] = { text: e.target.value };
                                  copy[qi] = qcopy;
                                  return copy;
                                })
                              }
                              style={{ flex: 1 }}
                            />
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                setQuestions((prev) => {
                                  const copy = [...prev];
                                  const qcopy = { ...copy[qi], options: [...copy[qi].options] };
                                  qcopy.options.splice(oi, 1);
                                  if (qcopy.options.length === 0) qcopy.options = [{ text: "Option 1" }];
                                  copy[qi] = qcopy;
                                  return copy;
                                })
                              }
                            >
                              ❌
                            </button>
                          </div>
                        ))}
                        <button
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            setQuestions((prev) => {
                              const copy = [...prev];
                              const qcopy = { ...copy[qi], options: [...copy[qi].options, { text: `Option ${copy[qi].options.length + 1}` }] };
                              copy[qi] = qcopy;
                              return copy;
                            })
                          }
                        >
                          ➕ Add Option
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Create Button */}
          <button 
            className="btn btn-success" 
            disabled={!ethersSigner || questions.length === 0} 
            onClick={createForm}
          >
            🚀 Create Questionnaire
          </button>
        </div>
      </div>

      {/* Questionnaire List */}
      <div className="form-section fade-in">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <h2 className="section-title">📋 Available Questionnaires</h2>
          <button className="btn btn-secondary" disabled={!contract} onClick={loadForms}>
            🔄 Refresh
          </button>
        </div>

        <div className="grid" style={{ marginTop: "1rem" }}>
          {forms.length === 0 ? (
            <div className="card-secondary" style={{ textAlign: "center", padding: "2rem" }}>
              <div className="text-sm">No questionnaires found. Click "Refresh" to load from blockchain.</div>
            </div>
          ) : (
            forms.map((f) => (
              <div key={f.formId} className="card slide-in">
                <div className="grid" style={{ gap: "0.75rem" }}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <div className="badge badge-primary">ID: {f.formId}</div>
                    {isCreator(f) && <div className="badge badge-success">Your Questionnaire</div>}
                  </div>
                  
                  <div className="grid-2">
                    <div className="text-sm">
                      <strong>Creator:</strong> <span className="mono">{f.creator.slice(0, 8)}...{f.creator.slice(-6)}</span>
                    </div>
                    <div className="text-sm">
                      <strong>Questions:</strong> {f.numQuestions}
                    </div>
                    <div className="text-sm">
                      <strong>Start:</strong> {formatEpoch(f.startTime)}
                    </div>
                    <div className="text-sm">
                      <strong>End:</strong> {formatEpoch(f.endTime)}
                    </div>
                  </div>

                  <button
                    className="btn btn-secondary"
                    onClick={() => toggleExpandForm(f.formId, f.numQuestions)}
                  >
                    {expandedForms.includes(f.formId) ? "🔼 Hide Questions" : "🔽 Show Questions"}
                  </button>

                  {expandedForms.includes(f.formId) && (
                    <div className="grid fade-in" style={{ gap: "1rem", marginTop: "1rem" }}>
                      {(questionsByForm[f.formId] || []).map((q, qi) => (
                        <div key={qi} className="question-item">
                          <div className="row" style={{ marginBottom: "0.75rem" }}>
                            <div className="badge badge-primary">Q{qi + 1}</div>
                            <div className="badge badge-warning">{q.qtype}</div>
                          </div>
                          
                          <div className="subtitle" style={{ marginBottom: "1rem" }}>{q.prompt}</div>

                          {/* Answer Options */}
                          {q.qtype === "Single" && (
                            <div className="grid">
                              {q.options.map((op, oi) => {
                                const a = getAnswer(f.formId, qi);
                                const checked = (a.selectedOptionIndexes || [])[0] === oi;
                                return (
                                  <label key={oi} className={`answer-option ${checked ? 'border-primary' : ''}`}>
                                    <input
                                      type="radio"
                                      name={`single-${f.formId}-${qi}`}
                                      checked={!!checked}
                                      disabled={userSubmitted(f.formId)}
                                      onChange={() => setSingleSelection(f.formId, qi, oi)}
                                    />
                                    <span>{op}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {q.qtype === "Multiple" && (
                            <div className="grid">
                              {q.options.map((op, oi) => {
                                const a = getAnswer(f.formId, qi);
                                const checked = (a.selectedOptionIndexes || []).includes(oi);
                                return (
                                  <label key={oi} className={`answer-option ${checked ? 'border-primary' : ''}`}>
                                    <input
                                      type="checkbox"
                                      checked={!!checked}
                                      disabled={userSubmitted(f.formId)}
                                      onChange={() => toggleMultiSelection(f.formId, qi, oi)}
                                    />
                                    <span>{op}</span>
                                  </label>
                                );
                              })}
                            </div>
                          )}

                          {q.qtype === "Text" && (
                            <input
                              className="input"
                              placeholder="Enter your text answer (will be hashed on-chain)"
                              value={getAnswer(f.formId, qi).text}
                              disabled={userSubmitted(f.formId)}
                              onChange={(e) => setTextAnswer(f.formId, qi, e.target.value)}
                            />
                          )}

                          {/* Creator Tools */}
                          {isCreator(f) && (
                            <div className="card-secondary" style={{ marginTop: "1rem" }}>
                              <div className="text-sm" style={{ marginBottom: "0.5rem", fontWeight: "600" }}>
                                Creator Tools:
                              </div>
                              {q.qtype !== "Text" ? (
        <div className="row">
                                  {q.options.map((_, oi) => {
                                    const key = `${f.formId}-${qi}-${oi}`;
                                    const count = decryptedCounts[key];
                                    return (
                                      <button 
                                        key={oi} 
                                        className="btn btn-sm btn-secondary" 
                                        disabled={!ethersSigner || !instance || !address} 
                                        onClick={() => decryptOptionCountFor(f.formId, qi, oi)}
                                      >
                                        🔓 Option {oi + 1}{count ? `: ${count}` : ""}
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <button 
                                  className="btn btn-sm btn-secondary" 
                                  disabled={!ethersSigner || !instance || !address} 
                                  onClick={() => decryptTextCountFor(f.formId, qi)}
                                >
                                  🔓 Text Responses{decryptedTextCounts[`${f.formId}-${qi}`] ? `: ${decryptedTextCounts[`${f.formId}-${qi}`]}` : ""}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ))}

                      {/* Submit Button */}
                      {!userSubmitted(f.formId) ? (
                        <button
                          className="btn btn-success"
                          disabled={!ethersSigner || !instance || !address}
                          onClick={() => submitFormAnswers(f.formId)}
                        >
                          ✅ Submit Answers
                        </button>
                      ) : (
                        <div className="card-secondary" style={{ textAlign: "center" }}>
                          <div className="text-sm">✅ You have already submitted this questionnaire</div>
                        </div>
                      )}

                      {/* Respondents List (Creator Only) */}
                      {isCreator(f) && (
                        <div className="card-secondary">
                          <div className="section-title" style={{ marginBottom: "1rem" }}>
                            👥 Respondents ({(respondentsByForm[f.formId] || []).length})
                          </div>
                          {(respondentsByForm[f.formId] || []).length === 0 ? (
                            <div className="text-sm">No submissions yet</div>
                          ) : (
                            <div className="grid">
                              {(respondentsByForm[f.formId] || []).map((addr) => (
                                <div key={addr} className="card">
                                  <div className="mono text-sm" style={{ marginBottom: "0.5rem" }}>
                                    {addr.slice(0, 8)}...{addr.slice(-6)}
                                  </div>
                                  {(questionsByForm[f.formId] || []).map((qv, qi) => (
                                    qv.qtype === 'Text' ? (
                                      <TextHashItem key={`${addr}-${qi}`} contract={contract} formId={f.formId} qi={qi} respondent={addr} />
                                    ) : null
                                  ))}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}