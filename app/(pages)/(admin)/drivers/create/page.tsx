"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast, Toaster } from "sonner";
import { motion } from "framer-motion";
import DashboardLayout from "@/components/layout/Dashboard";
import DateField from "@/components/DateInpute";

const DriverSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  phone: z.string().optional().nullable(),
  address: z.string().min(5, "Address is required"),
  profileImage: z.string().optional().nullable(),
  licenseNo: z.string().optional().nullable(),
  licenseImage: z.string().optional().nullable(),
  licenseExp: z.string().min(1, "License expiry date is required"),
  accountName: z.string().optional().nullable(),
  accountNumber: z.string().optional().nullable(),
  bank: z.string().optional().nullable(),
  guarantorForm: z.string().optional().nullable(),
  fingerPrint: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

type FormValues = z.infer<typeof DriverSchema>;

// ─── Helpers ────────────────────────────────────────────────────────────────
function Field({
  label,
  error,
  children,
  hint,
  required,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  hint?: string;
  required?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold uppercase tracking-widest text-[#526158]">
        {label}
        {required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-[#526158]">{hint}</p>}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}

function TextInput({
  error,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { error?: boolean }) {
  return (
    <input
      {...props}
      className={`w-full bg-[#F3F6F4] border rounded-lg px-3 py-2.5 text-xs text-[#17221D] placeholder-[#526158] focus:outline-none transition-colors ${
        error
          ? "border-red-700/60 focus:border-red-500"
          : "border-[#DCE5E0] focus:border-[#B8860B]/50"
      }`}
    />
  );
}

function TextArea({
  error,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: boolean }) {
  return (
    <textarea
      {...props}
      rows={3}
      className={`w-full bg-[#F3F6F4] border rounded-lg px-3 py-2.5 text-xs text-[#17221D] placeholder-[#526158] focus:outline-none transition-colors resize-none ${
        error
          ? "border-red-700/60 focus:border-red-500"
          : "border-[#DCE5E0] focus:border-[#B8860B]/50"
      }`}
    />
  );
}

// ─── File upload tile ────────────────────────────────────────────────────────
function FileTile({
  label,
  icon,
  preview,
  accept,
  onFile,
  onRemove,
  hint,
}: {
  label: string;
  icon: string;
  preview?: string | null;
  accept: string;
  onFile: (f: File) => void;
  onRemove: () => void;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold uppercase tracking-widest text-[#526158]">{label}</label>
      <div className="relative group">
        <div
          className="w-full h-24 rounded-xl border-2 border-dashed border-white/10 bg-[#F3F6F4] flex items-center justify-center overflow-hidden transition-colors group-hover:border-[#B8860B]/40"
          style={
            preview
              ? { backgroundImage: `url(${preview})`, backgroundSize: "cover", backgroundPosition: "center", borderStyle: "solid", borderColor: "rgba(200,169,110,0.3)" }
              : undefined
          }
        >
          {!preview && (
            <div className="text-center pointer-events-none">
              <div className="text-2xl mb-1">{icon}</div>
              <p className="text-xs text-[#526158]">Click to upload</p>
            </div>
          )}
        </div>
        <label className="absolute inset-0 cursor-pointer rounded-xl">
          <input type="file" accept={accept} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); }} />
        </label>
      </div>
      {hint && <p className="text-xs text-[#526158]">{hint}</p>}
      {preview && (
        <button type="button" onClick={onRemove} className="text-xs text-red-400 hover:text-red-300 transition-colors">
          Remove
        </button>
      )}
    </div>
  );
}

export default function DriverCreatePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  const [profileFile, setProfileFile] = useState<File | null>(null);
  const [licenseFile, setLicenseFile] = useState<File | null>(null);
  const [guarantorFile, setGuarantorFile] = useState<File | null>(null);

  const [profilePreview, setProfilePreview] = useState<string | null>(null);
  const [licensePreview, setLicensePreview] = useState<string | null>(null);
  const [guarantorPreview, setGuarantorPreview] = useState<string | null>(null);

  const { register, handleSubmit, setValue, watch, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(DriverSchema),
    defaultValues: { name: "", phone: "", address: "" },
  });

  const watched = watch();

  // Previews
  useEffect(() => {
    if (!profileFile) { setProfilePreview(null); return; }
    const url = URL.createObjectURL(profileFile);
    setProfilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [profileFile]);

  useEffect(() => {
    if (!licenseFile) { setLicensePreview(null); return; }
    const url = URL.createObjectURL(licenseFile);
    setLicensePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [licenseFile]);

  useEffect(() => {
    if (!guarantorFile) { setGuarantorPreview(null); return; }
    const url = URL.createObjectURL(guarantorFile);
    setGuarantorPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [guarantorFile]);

  async function uploadFile(file: File): Promise<string> {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/auth/users/upload_profile", { method: "POST", body: fd });
    if (!res.ok) throw new Error("Upload failed");
    const json = await res.json();
    if (!json?.ok || !json?.url) throw new Error("Upload returned no URL");
    return json.url as string;
  }

  async function onSubmit(payload: FormValues) {
    setLoading(true);
    try {
      // Upload files in parallel
      const [profileUrl, licenseUrl, guarantorUrl] = await Promise.all([
        profileFile ? uploadFile(profileFile) : Promise.resolve(null),
        licenseFile ? uploadFile(licenseFile) : Promise.resolve(null),
        guarantorFile ? uploadFile(guarantorFile) : Promise.resolve(null),
      ]);

      if (profileUrl) payload.profileImage = profileUrl;
      if (licenseUrl) payload.licenseImage = licenseUrl;
      if (guarantorUrl) payload.guarantorForm = guarantorUrl;

      const res = await fetch("/api/auth/users/driver", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json().catch(() => ({}));

      if (res.status === 201) {
        toast.success("Driver onboarded successfully");
        router.push(`/drivers/capture-fingerprint/${json?.driver?.id}`);
        return;
      }
      if (res.status === 409) {
        toast.error(json?.message ?? "A driver with this license already exists");
        return;
      }
      toast.error(json?.message ?? "Could not create driver");
    } catch (err: any) {
      toast.error(err?.message ?? "Upload or server error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <DashboardLayout>
      <Toaster theme="dark" position="top-right" />
      <div className="min-h-screen bg-[#F3F6F4] text-[#17221D]" >

        {/* ── HEADER ── */}
        <div className="border-b border-[#DCE5E0] bg-[#F3F6F4]/80 backdrop-blur sticky top-0 z-30">
          <div className="max-w-3xl mx-auto px-6 py-4 flex items-center gap-4">
            <button onClick={() => router.back()} className="text-[#526158] hover:text-[#17221D] transition-colors text-lg">←</button>
            <div>
              <h1 className="text-base font-bold tracking-wider">Driver Onboarding</h1>
              <p className="text-xs text-[#526158] mt-0.5">Register a new driver to the fleet</p>
            </div>
          </div>
        </div>

        <div className="max-w-3xl mx-auto px-6 py-8">
          <motion.form
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            onSubmit={handleSubmit(onSubmit)}
            className="space-y-5"
          >
            {/* ── Section 1: Profile photo + personal info ── */}
            <div className="bg-white border border-[#DCE5E0] rounded-xl p-6 space-y-5">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#526158]">Personal Information</h2>

              {/* Avatar */}
              <div className="flex items-center gap-5">
                <div className="relative group flex-shrink-0">
                  <div
                    className="w-20 h-20 rounded-full border-2 border-white/10 bg-[#F3F6F4] flex items-center justify-center overflow-hidden"
                    style={profilePreview ? { backgroundImage: `url(${profilePreview})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}
                  >
                    {!profilePreview && (
                      <span className="text-[#526158] text-3xl">{watched.name?.[0]?.toUpperCase() ?? "👤"}</span>
                    )}
                  </div>
                  <label className="absolute inset-0 rounded-full cursor-pointer flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="text-xs text-[#17221D] font-semibold">CHANGE</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => setProfileFile(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
                <div className="flex-1 space-y-1">
                  <p className="text-xs text-[#33443B] font-medium">Profile photo</p>
                  <p className="text-xs text-[#526158]">Hover to upload. PNG or JPG recommended.</p>
                  {profilePreview && (
                    <button type="button" onClick={() => { setProfilePreview(null); setProfileFile(null); }} className="text-xs text-red-400 hover:text-red-300 transition-colors">
                      Remove photo
                    </button>
                  )}
                </div>
              </div>

              <Field label="Full Name" error={errors.name?.message} required>
                <TextInput {...register("name")} placeholder="e.g. Ahmed Musa" error={!!errors.name} />
              </Field>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Phone Number" error={errors.phone?.message}>
                  <TextInput {...register("phone")} placeholder="+234 800 000 0000" error={!!errors.phone} />
                </Field>
                <Field label="Address" error={errors.address?.message} required>
                  <TextInput {...register("address")} placeholder="Home address" error={!!errors.address} />
                </Field>
              </div>

              <Field label="Notes" hint="Optional — additional information about this driver">
                <TextArea {...register("notes")} placeholder="Any relevant notes…" />
              </Field>
            </div>

            {/* ── Section 2: License ── */}
            <div className="bg-white border border-[#DCE5E0] rounded-xl p-6 space-y-5">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#526158]">Driver's License</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="License Number">
                  <TextInput {...register("licenseNo")} placeholder="e.g. LN-00123456" />
                </Field>

                <div>
                  <DateField
                    label="License Expiry Date"
                    value={watched.licenseExp}
                    onSelectISO={(iso) => setValue("licenseExp", iso, { shouldValidate: true })}
                  />
                  {errors.licenseExp && <p className="text-xs text-red-400 mt-1">{errors.licenseExp.message}</p>}
                </div>
              </div>

              <FileTile
                label="License Image"
                icon="🪪"
                preview={licensePreview}
                accept="image/*,application/pdf"
                onFile={setLicenseFile}
                onRemove={() => { setLicensePreview(null); setLicenseFile(null); }}
                hint="Upload a photo or scan of the driver's license"
              />
            </div>

            {/* ── Section 3: Bank details ── */}
            <div className="bg-white border border-[#DCE5E0] rounded-xl p-6 space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#526158]">Bank Details</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field label="Bank Name">
                  <TextInput {...register("bank")} placeholder="e.g. GTBank" />
                </Field>
                <Field label="Account Name">
                  <TextInput {...register("accountName")} placeholder="Account name" />
                </Field>
                <Field label="Account Number" hint="10-digit NUBAN">
                  <TextInput {...register("accountNumber")} placeholder="0123456789" maxLength={10} />
                </Field>
              </div>
            </div>

            {/* ── Section 4: Documents ── */}
            <div className="bg-white border border-[#DCE5E0] rounded-xl p-6 space-y-4">
              <h2 className="text-xs font-bold uppercase tracking-widest text-[#526158]">Supporting Documents</h2>
              <FileTile
                label="Guarantor Form"
                icon="📄"
                preview={guarantorPreview}
                accept="image/*,application/pdf"
                onFile={setGuarantorFile}
                onRemove={() => { setGuarantorPreview(null); setGuarantorFile(null); }}
                hint="Scanned guarantor form — image or PDF"
              />
            </div>

            {/* ── Fingerprint notice ── */}
            <div className="flex items-center gap-3 bg-white border border-[#B8860B]/20 rounded-xl px-5 py-4">
              <span className="text-2xl flex-shrink-0">🖐</span>
              <div>
                <p className="text-xs font-semibold text-brand-accent-foreground">Fingerprint Capture</p>
                <p className="text-xs text-[#526158] mt-0.5">
                  After creating the driver, you'll be redirected to the biometric enrollment page to capture the fingerprint.
                </p>
              </div>
            </div>

            {/* ── Actions ── */}
            <div className="flex items-center gap-3 pb-8">
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2.5 rounded-lg text-xs bg-[#B8860B] text-[#17221D] font-bold hover:bg-[#C9960D] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                {loading && <div className="w-3.5 h-3.5 border-2 border-[#0D1117] border-t-transparent rounded-full animate-spin" />}
                {loading ? "Creating…" : "Create Driver"}
              </button>
              <button
                type="button"
                onClick={() => router.back()}
                className="px-6 py-2.5 rounded-lg text-xs border border-[#DCE5E0] text-[#526158] hover:text-[#17221D] hover:border-[#B8860B]/30 transition-colors"
              >
                Cancel
              </button>
            </div>
          </motion.form>
        </div>
      </div>
    </DashboardLayout>
  );
}
