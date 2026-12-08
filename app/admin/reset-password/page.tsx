"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (password.length < 8) {
      setMessage("Password must be at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({
        password,
      });

      if (error) {
        setMessage(error.message);
        setLoading(false);
        return;
      }

      router.replace("/admin/dashboard");
      router.refresh();
    } catch {
      setMessage("Failed to update access key. Please verify your connection.");
      setLoading(false);
    }
  }

  return (
    <div className="w-full flex-1 flex items-center justify-center py-16 md:py-24 px-4 bg-black min-h-[calc(100vh-72px)]">
      <div className="w-full max-w-md border border-[#262626] bg-surface-container-low p-8 md:p-10">
        <div className="border-b border-[#262626] pb-6 mb-8 space-y-2">
          <div className="flex items-center gap-2 font-label-mono text-label-mono uppercase tracking-widest text-primary-text font-bold">
            <span className="w-2 h-2 bg-primary inline-block" aria-hidden="true" />
            <span>ÖTZI ADMIN</span>
          </div>

          <h1 className="font-headline-md text-headline-md uppercase tracking-tight text-white m-0 font-bold">
            SET NEW ACCESS KEY
          </h1>

          <p className="font-body-sm text-body-sm text-paper-dim m-0 leading-relaxed">
            Choose a new password for your studio account.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="space-y-2">
            <label
              htmlFor="password"
              className="block font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold"
            >
              NEW ACCESS KEY
            </label>

            <input
              id="password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              required
              aria-describedby={message ? "reset-password-error" : undefined}
              className="w-full bg-black border border-[#6b6b6b] text-white p-4 font-body-md text-body-md focus:outline-none focus-visible:border-white transition-colors"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="confirmPassword"
              className="block font-label-mono text-label-mono uppercase tracking-widest text-paper-dim font-bold"
            >
              CONFIRM ACCESS KEY
            </label>

            <input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
              aria-describedby={message ? "reset-password-error" : undefined}
              className="w-full bg-black border border-[#6b6b6b] text-white p-4 font-body-md text-body-md focus:outline-none focus-visible:border-white transition-colors"
            />
          </div>

          {message && (
            <p
              id="reset-password-error"
              role="alert"
              className="border border-primary bg-black p-3 font-label-mono text-xs text-primary-text uppercase tracking-wider m-0"
            >
              {message}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-primary hover:bg-white text-white hover:text-black border border-primary hover:border-white px-6 py-4 font-label-action text-xs uppercase tracking-widest font-bold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? "UPDATING..." : "UPDATE ACCESS KEY →"}
          </button>
        </form>
      </div>
    </div>
  );
}
