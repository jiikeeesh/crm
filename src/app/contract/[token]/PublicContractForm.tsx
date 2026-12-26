"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { submitPublicContractAction } from "@/actions/contracts";
import { ModernDatePicker } from "@/components/ModernDatePicker";
import {
  getContractTemplate,
  type ContractTemplateId,
} from "@/lib/contract-template";
import {
  CheckCircle2,
  Download,
  Eraser,
  PenTool,
  Type,
  ShieldCheck,
} from "lucide-react";

export function PublicContractForm({
  token,
  contractId,
  templateType = "STANDARD",
  defaultName,
  defaultEmail,
  defaultStartDate,
  defaultAbn = "",
  defaultAddress = "",
  defaultPhone = "",
}: {
  token: string;
  contractId: string;
  templateType?: ContractTemplateId;
  defaultName: string;
  defaultEmail: string;
  defaultStartDate: string;
  defaultAbn?: string;
  defaultAddress?: string;
  defaultPhone?: string;
}) {
  const tpl = getContractTemplate(templateType);
  const [state, action, pending] = useActionState(
    submitPublicContractAction,
    undefined
  );

  const [sigMode, setSigMode] = useState<"DRAWN" | "TYPED">("DRAWN");
  const [fullName, setFullName] = useState(defaultName);
  const [typedSig, setTypedSig] = useState(defaultName);
  const [drawnDataUrl, setDrawnDataUrl] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || sigMode !== "DRAWN") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#07222b";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, [sigMode]);

  const getCoords = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoords(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoords(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      setDrawnDataUrl(canvas.toDataURL("image/png"));
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setDrawnDataUrl("");
  };

  if (state?.ok && state.downloadUrl) {
    return (
      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 sm:p-8 text-center space-y-4">
        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-emerald-950">
            Contract Signed &amp; Locked
          </h2>
          <p className="text-sm text-emerald-800 max-w-md mx-auto">
            Thank you! Your Sole Trader / Subcontractor Services Agreement (
            <strong>{contractId}</strong>) has been recorded and a copy has been
            emailed to you.
          </p>
        </div>
        <div className="pt-2">
          <a
            href={state.downloadUrl}
            className="inline-flex items-center gap-2 px-5 py-3 bg-[#0a6c7a] hover:bg-[#085864] text-white text-sm font-bold rounded-xl shadow-sm transition"
          >
            <Download className="w-4 h-4" />
            Download Signed Contract (PDF)
          </a>
        </div>
      </div>
    );
  }

  const fe = state?.fieldErrors || {};

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="signatureType" value={sigMode} />
      <input
        type="hidden"
        name="signatureData"
        value={sigMode === "DRAWN" ? drawnDataUrl : typedSig}
      />

      {state?.error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-medium">
          {state.error}
        </div>
      )}

      {/* Contractor / Employee Personal & ID Details */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
          {tpl.requiresAustralianAbn
            ? "1. Contractor Details (Sole Trader / Subcontractor)"
            : "1. Employee Details (Remote — Nepal)"}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Full Legal Name *
            </label>
            <input
              name="fullLegalName"
              required
              value={fullName}
              onChange={(e) => {
                const v = e.target.value;
                setFullName(v);
                if (!typedSig || typedSig === fullName) {
                  setTypedSig(v);
                }
              }}
              placeholder="Your full legal name"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            />
            {fe.fullLegalName && (
              <p className="text-xs text-rose-600 mt-1">{fe.fullLegalName}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {tpl.requiresAustralianAbn
                ? "ABN (11 Digits) *"
                : "Citizenship / PAN / ID No. *"}
            </label>
            <input
              name="abn"
              required
              defaultValue={defaultAbn}
              inputMode={tpl.requiresAustralianAbn ? "numeric" : "text"}
              placeholder={
                tpl.requiresAustralianAbn
                  ? "e.g. 51 824 753 556"
                  : "e.g. Citizenship No. or PAN"
              }
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-xl bg-white"
            />
            {fe.abn && <p className="text-xs text-rose-600 mt-1">{fe.abn}</p>}
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {tpl.requiresAustralianAbn
                ? "Street Address *"
                : "Residential Address (Nepal) *"}
            </label>
            <input
              name="address"
              required
              defaultValue={defaultAddress}
              placeholder={
                tpl.requiresAustralianAbn
                  ? "e.g. 12 Example St, Parramatta NSW 2150"
                  : "e.g. Kathmandu / Pokhara, Nepal"
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            />
            {fe.address && (
              <p className="text-xs text-rose-600 mt-1">{fe.address}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Phone Number *
            </label>
            <input
              name="phone"
              type="tel"
              required
              defaultValue={defaultPhone}
              placeholder={
                tpl.requiresAustralianAbn ? "04XX XXX XXX" : "+977 98XXXXXXXX"
              }
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            />
            {fe.phone && (
              <p className="text-xs text-rose-600 mt-1">{fe.phone}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Email Address *
            </label>
            <input
              name="email"
              type="email"
              required
              defaultValue={defaultEmail}
              placeholder="you@example.com"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white"
            />
            {fe.email && (
              <p className="text-xs text-rose-600 mt-1">{fe.email}</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Start Date *
            </label>
            <ModernDatePicker
              name="startDate"
              mode="date"
              required
              defaultValue={
                defaultStartDate || new Date().toISOString().slice(0, 10)
              }
              placeholder="Select start date"
            />
            {fe.startDate && (
              <p className="text-xs text-rose-600 mt-1">{fe.startDate}</p>
            )}
          </div>

          <div className="flex items-center pt-5">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                name="gstRegistered"
                className="w-4 h-4 accent-[#0a6c7a]"
              />
              I am registered for GST
            </label>
          </div>
        </div>
      </div>

      {/* Section 16 Acceptance & Digital Signature */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
          2. Acceptance &amp; Digital Signature (Section 16)
        </h3>

        <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm text-slate-800">
          <div className="text-xs font-bold text-slate-600 uppercase">
            By signing, I confirm:
          </div>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              name="acceptUnderstanding"
              required
              className="mt-0.5 w-4 h-4 accent-[#0a6c7a]"
            />
            <span>
              <strong>Full understanding</strong> — {tpl.acceptanceCheckboxes.understanding}
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              name="acceptIndependent"
              required
              className="mt-0.5 w-4 h-4 accent-[#0a6c7a]"
            />
            <span>
              <strong>Independent status</strong> — {tpl.acceptanceCheckboxes.independent}
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              name="acceptTerms"
              required
              className="mt-0.5 w-4 h-4 accent-[#0a6c7a]"
            />
            <span>
              <strong>Acceptance of all terms</strong> — {tpl.acceptanceCheckboxes.terms}
            </span>
          </label>
        </div>

        {/* Signature Mode Toggle */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setSigMode("DRAWN")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  sigMode === "DRAWN"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                <PenTool className="w-3.5 h-3.5" />
                Draw Signature
              </button>
              <button
                type="button"
                onClick={() => setSigMode("TYPED")}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  sigMode === "TYPED"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600"
                }`}
              >
                <Type className="w-3.5 h-3.5" />
                Type Signature
              </button>
            </div>

            {sigMode === "DRAWN" && (
              <button
                type="button"
                onClick={clearCanvas}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>

          {sigMode === "DRAWN" ? (
            <div className="space-y-1.5">
              <canvas
                ref={canvasRef}
                width={640}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-40 bg-white border-2 border-dashed border-slate-300 rounded-xl touch-none cursor-crosshair"
              />
              <p className="text-[11px] text-slate-400">
                Sign above using your finger (mobile/tablet) or mouse (PC).
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                value={typedSig}
                onChange={(e) => setTypedSig(e.target.value)}
                placeholder="Type your full legal name"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white"
              />
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center">
                <span className="font-serif italic text-3xl text-[#07222b]">
                  {typedSig || "Your Signature Preview"}
                </span>
              </div>
            </div>
          )}

          {state?.signatureError && (
            <p className="text-xs text-rose-600 font-medium">
              {state.signatureError}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={pending}
          className="w-full py-3.5 px-5 bg-[#0a6c7a] hover:bg-[#085864] disabled:opacity-60 text-white text-sm font-bold rounded-xl shadow-sm flex items-center justify-center gap-2 cursor-pointer transition"
        >
          <ShieldCheck className="w-4 h-4" />
          {pending
            ? "Signing & Generating PDF..."
            : "Sign & Submit Agreement"}
        </button>
      </div>
    </form>
  );
}
