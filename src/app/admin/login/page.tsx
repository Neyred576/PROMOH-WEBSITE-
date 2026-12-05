"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Eye, EyeOff, ShieldAlert, Shield } from "lucide-react";
import Image from "next/image";
import { auth, db } from "@/lib/firebase/client";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithCustomToken,
  onAuthStateChanged,
} from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";

const ADMIN_EMAILS = ["admin@promoh.com", "superadmin@promoh.com"];

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp("(^| )" + name + "=([^;]+)"));
  return match ? decodeURIComponent(match[2]) : null;
}

export default function AdminLoginPage() {
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const isLoggingInRef = useRef(false);
  const router = useRouter();

  // Only skip login if BOTH session cookie exists AND Firebase Auth is active as admin
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      if (isLoggingInRef.current) return;
      const session = getCookie("admin_session");
      if (session === "authenticated" && user?.email && ADMIN_EMAILS.includes(user.email)) {
        router.replace("/admin/dashboard");
      } else if (session === "authenticated" && !user) {
        // Clear stale cookie
        document.cookie = "admin_session=; path=/; expires=Thu, 01 Jan 1970 00:00:01 GMT;";
      }
    });
    return () => unsub();
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    isLoggingInRef.current = true;

    try {
      const res = await fetch("/api/admin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data?.error || "Incorrect master password. Please try again.");
        setLoading(false);
        isLoggingInRef.current = false;
        return;
      }

      // Establish Firebase Auth session as admin so Firestore real-time snapshots and rules succeed
      let signedInUser = null;
      if (data?.customToken) {
        try {
          const cred = await signInWithCustomToken(auth, data.customToken);
          signedInUser = cred.user;
        } catch (tokenErr) {
          console.warn("Custom token sign-in failed, falling back to password auth:", tokenErr);
        }
      }

      if (!signedInUser) {
        try {
          const cred = await signInWithEmailAndPassword(auth, "admin@promoh.com", password);
          signedInUser = cred.user;
        } catch (authErr: any) {
          if (authErr.code === "auth/user-not-found" || authErr.code === "auth/invalid-credential") {
            try {
              const cred = await createUserWithEmailAndPassword(auth, "admin@promoh.com", password);
              signedInUser = cred.user;
            } catch (createErr: any) {
              console.error("Admin Firebase Auth error:", createErr);
              setError(
                createErr?.code === "auth/email-already-in-use"
                  ? "Master password verified, but the admin Firebase account password does not match. Ensure FIREBASE_PRIVATE_KEY is configured in deployment or update the admin@promoh.com password in Firebase Console."
                  : `Firebase authentication failed (${createErr?.code || "unknown error"}). Please try again.`
              );
              setLoading(false);
              isLoggingInRef.current = false;
              return;
            }
          } else {
            console.error("Admin Firebase Auth error:", authErr);
            setError(`Firebase authentication failed (${authErr?.code || "unknown error"}). Please try again.`);
            setLoading(false);
            isLoggingInRef.current = false;
            return;
          }
        }
      }

      if (!signedInUser?.email || !ADMIN_EMAILS.includes(signedInUser.email)) {
        setError("Could not establish admin session. Please refresh and try again.");
        setLoading(false);
        isLoggingInRef.current = false;
        return;
      }

      await setDoc(
        doc(db, "users", signedInUser.uid),
        {
          email: signedInUser.email,
          role: "admin",
          displayName: "System Administrator",
        },
        { merge: true }
      ).catch(() => {});

      // Set session cookie valid for 8 hours (SameSite=Lax works cleanly across external links)
      document.cookie = "admin_session=authenticated; path=/; max-age=28800; SameSite=Lax";
      isLoggingInRef.current = false;
      router.push("/admin/dashboard");
    } catch {
      setError("Network error. Please check your connection and try again.");
      setLoading(false);
      isLoggingInRef.current = false;
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-white p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="flex flex-col items-center mb-8 gap-3">
          <Image src="/logo.png" alt="Promoh Admin" width={56} height={56} className="w-auto h-12" />
          <div className="flex items-center gap-2 text-secondary-500 text-sm">
            <Shield className="w-4 h-4 text-primary-600" />
            <span>Restricted Access Portal</span>
          </div>
        </div>

        <Card className="bg-white border-secondary-200 text-secondary-900 shadow-xl">
          <CardHeader className="text-center pb-4">
            <CardTitle className="text-2xl text-secondary-900">Admin Login</CardTitle>
            <CardDescription className="text-secondary-500">
              Enter your master password to access the control center.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleLogin} className="space-y-5">
              {error && (
                <div className="p-3 bg-red-50 text-red-600 text-sm rounded-xl border border-red-200 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0" />
                  {error}
                </div>
              )}

              <div>
                <label className="text-sm font-medium text-secondary-700 block mb-2">
                  Master Password
                </label>
                <div className="relative">
                  <Input
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    autoFocus
                    placeholder="Enter master password"
                    className="pr-12 bg-white border-secondary-300 text-secondary-900 placeholder:text-secondary-400 focus-visible:ring-primary-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw(!showPw)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 text-secondary-400 hover:text-secondary-600 transition-colors"
                  >
                    {showPw ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-semibold"
                isLoading={loading}
              >
                <Shield className="w-4 h-4 mr-2" />
                Access Dashboard
              </Button>
            </form>

            <div className="mt-6 pt-4 border-t border-slate-700 text-center">
              <a href="/" className="text-sm text-slate-500 hover:text-slate-300 transition-colors">
                ← Back to Promoh
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
