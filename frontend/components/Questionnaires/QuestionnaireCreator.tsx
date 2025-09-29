"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMetaMaskEthersSigner } from "@/hooks/metamask/useMetaMaskEthersSigner";
import { SurveyAddresses } from "@/abi/SurveyAddresses";
import { SurveyABI } from "@/abi/SurveyABI";
import { ethers } from "ethers";

type OptionInput = { text: string };
type QuestionInput = { 
  type: "Single" | "Multiple" | "Text"; 
  prompt: string; 
  options: OptionInput[] 
};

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

export function QuestionnaireCreator() {
  const router = useRouter();
  const [questions, setQuestions] = useState<QuestionInput[]>([]);
  const [startTimeInput, setStartTimeInput] = useState<string>("");
  const [endTimeInput, setEndTimeInput] = useState<string>("");
  const [message, setMessage] = useState<string>("");
  const [creating, setCreating] = useState(false);

  const {
    chainId,
    isConnected,
    ethersSigner,
  } = useMetaMaskEthersSigner();

  const createForm = async () => {
    if (!ethersSigner || !chainId) {
      setMessage("Please connect your wallet first");
      return;
    }

    const validationError = validateQuestionsBeforeCreate(questions);
    if (validationError) {
      setMessage(validationError);
      return;
    }

    const addressEntry = SurveyAddresses[String(chainId) as keyof typeof SurveyAddresses];
    if (!addressEntry || addressEntry.address === ethers.ZeroAddress) {
      setMessage("Contract not available on this network");
      return;
    }

    const contract = new ethers.Contract(addressEntry.address, SurveyABI.abi, ethersSigner);

    const qtypes = questions.map((q) => (q.type === "Single" ? 0 : q.type === "Multiple" ? 1 : 2));
    const prompts = questions.map((q) => q.prompt.trim());
    const optionsPerQuestion = questions.map((q) => (q.type === "Text" ? [] : q.options.map((o) => o.text.trim())));

    const startTimeSec = parseDateTimeToEpoch(startTimeInput);
    const endTimeSec = parseDateTimeToEpoch(endTimeInput);
    
    if (startTimeSec !== 0 && endTimeSec !== 0 && endTimeSec <= startTimeSec) {
      setMessage("End time must be after start time");
      return;
    }

    setCreating(true);
    setMessage("Creating survey...");
    
    try {
      const tx = await contract.createForm(startTimeSec, endTimeSec, qtypes, prompts, optionsPerQuestion);
      await tx.wait();
      setMessage("Survey created successfully!");
      
      // Reset form
      setQuestions([]);
      setStartTimeInput("");
      setEndTimeInput("");
      
      // Redirect to questionnaires page after a delay
      setTimeout(() => {
        router.push("/questionnaires");
      }, 2000);
    } catch (err: any) {
      setMessage(`Creation failed: ${err?.message || String(err)}`);
    } finally {
      setCreating(false);
    }
  };

  if (!isConnected) {
    return (
      <div className="card text-center">
        <div className="py-12">
          <div className="text-4xl mb-4">🔗</div>
          <h3 className="text-xl font-semibold mb-2">Connect Your Wallet</h3>
          <p className="text-muted mb-4">
            Connect your MetaMask wallet to create surveys
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="card">
        <h2 className="text-xl font-semibold mb-2">Create New Survey</h2>
        <p className="text-muted">
          Design a privacy-preserving survey using Fully Homomorphic Encryption
        </p>
      </div>

      {/* Time Settings */}
      <div className="card">
        <h3 className="font-semibold mb-4">Schedule (Optional)</h3>
        <div className="grid-2">
          <div>
            <label className="label">Start Time</label>
            <input
              type="datetime-local"
              className="input"
              value={startTimeInput}
              onChange={(e) => setStartTimeInput(e.target.value)}
            />
            <div className="text-xs text-muted mt-1">
              Leave empty for immediate start
            </div>
          </div>
          <div>
            <label className="label">End Time</label>
            <input
              type="datetime-local"
              className="input"
              value={endTimeInput}
              onChange={(e) => setEndTimeInput(e.target.value)}
            />
            <div className="text-xs text-muted mt-1">
              Leave empty for no end date
            </div>
          </div>
        </div>
      </div>

      {/* Add Question Buttons */}
      <div className="card">
        <h3 className="font-semibold mb-4">Add Questions</h3>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn btn-secondary"
            onClick={() => setQuestions((prev) => [...prev, { type: "Single", prompt: "", options: [{ text: "Option 1" }] }])}
          >
            ➕ Single Choice
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => setQuestions((prev) => [...prev, { type: "Multiple", prompt: "", options: [{ text: "Option 1" }, { text: "Option 2" }] }])}
          >
            ➕ Multiple Choice
          </button>
          <button
            className="btn btn-secondary"
            onClick={() => setQuestions((prev) => [...prev, { type: "Text", prompt: "", options: [] }])}
          >
            ➕ Text Question
          </button>
        </div>
      </div>

      {/* Questions List */}
      {questions.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Questions ({questions.length})</h3>
            <button
              className="btn btn-danger btn-sm"
              onClick={() => setQuestions([])}
            >
              🗑️ Clear All
            </button>
          </div>
          
          {questions.map((q, qi) => (
            <div key={qi} className="card">
              <div className="flex items-center justify-between mb-4">
                <div className="badge badge-primary">Question #{qi + 1}</div>
                <div className="flex items-center gap-2">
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
                    🗑️
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <div>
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
                  <div>
                    <label className="label">Options</label>
                    <div className="space-y-2">
                      {q.options.map((opt, oi) => (
                        <div key={oi} className="flex gap-2">
                          <input
                            className="input flex-1"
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
            </div>
          ))}
        </div>
      )}

      {/* Status Message */}
      {message && (
        <div className="card card-compact">
          <div className="text-sm text-center">
            📢 {message}
          </div>
        </div>
      )}

      {/* Create Button */}
      <div className="card">
        <button 
          className="btn btn-success w-full"
          disabled={creating || questions.length === 0} 
          onClick={createForm}
        >
          {creating ? "⏳ Creating..." : "🚀 Create Survey"}
        </button>
        
        {questions.length === 0 && (
          <div className="text-xs text-muted text-center mt-2">
            Add at least one question to create your survey
          </div>
        )}
      </div>
    </div>
  );
}
