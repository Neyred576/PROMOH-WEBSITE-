"use client";

import React, { useState, useEffect, useMemo, useRef, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import {
  MapPin,
  Crosshair,
  Navigation,
  Clock,
  ShieldCheck,
  MessageSquare,
  Phone,
  X,
  CheckCircle2,
  Sparkles,
  Radar,
  ArrowLeft,
  CreditCard,
  AlertCircle,
} from "lucide-react";
import Navbar from "@/components/layout/Navbar";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardContent } from "@/components/ui/Card";
import BookingStatusStepper from "@/components/booking/BookingStatusStepper";
import { useAuth } from "@/lib/contexts/AuthContext";
import { db } from "@/lib/firebase/client";
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  doc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";
import {
  KENYA_DEFAULT_CENTER,
  Coordinates,
  getCurrentBrowserLocation,
  reverseGeocodeKenya,
  geocodeKenyaAddress,
  resolveProviderCoordinates,
  calculateDistanceKm,
  formatDistance,
  estimateTravelMinutes,
} from "@/lib/geo";
import { formatCurrency } from "@/lib/currencies";
import { playNotificationChime } from "@/lib/audio";
import type { NearbyProMarker } from "@/components/dispatch/LiveDispatchMap";

const LiveDispatchMap = dynamic(
  () => import("@/components/dispatch/LiveDispatchMap"),
  {
    ssr: false,
    loading: () => (
      <div className="h-full w-full bg-secondary-100 animate-pulse rounded-2xl" />
    ),
  }
);

const DISPATCH_SERVICES = [
  "Plumbers",
  "Electricians",
  "Cleaners",
  "Mechanics",
  "Carpenters",
  "Painters",
  "Movers",
  "IT Specialists",
  "Home Repair",
  "Beauty Pros",
  "Tutors",
  "Other",
];

function InstantRequestContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();

  const initialService = searchParams.get("service") || "Plumbers";
  const trackBookingId = searchParams.get("bookingId");

  // Form & Location State
  const [service, setService] = useState(
    DISPATCH_SERVICES.includes(initialService) ? initialService : "Plumbers"
  );
  const [customService, setCustomService] = useState(
    !DISPATCH_SERVICES.includes(initialService) && initialService ? initialService : ""
  );
  const [address, setAddress] = useState("Nairobi, Kenya");
  const [customerCoords, setCustomerCoords] = useState<Coordinates>(KENYA_DEFAULT_CENTER);
  const [radiusKm, setRadiusKm] = useState<number>(10);
  const [notes, setNotes] = useState("");
  const [budget, setBudget] = useState("");
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // Online nearby pros (for ambient radar preview)
  const [approvedOnlinePros, setApprovedOnlinePros] = useState<any[]>([]);

  // Active dispatch & booking tracking
  const [activeDispatchId, setActiveDispatchId] = useState<string | null>(null);
  const [dispatchData, setDispatchData] = useState<any | null>(null);
  const [matchedBookingId, setMatchedBookingId] = useState<string | null>(trackBookingId);
  const [bookingData, setBookingData] = useState<any | null>(null);
  const prevDispatchStatusRef = useRef<string | null>(null);

  // Listen to online approved providers in Kenya for ambient count + map markers
  useEffect(() => {
    const q = query(
      collection(db, "providers"),
      where("status", "==", "Approved"),
      where("isOnline", "==", true)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setApprovedOnlinePros(list);
    });
    return () => unsub();
  }, []);

  // Auto-resume any currently searching dispatch for this user
  useEffect(() => {
    if (!user?.uid || trackBookingId || activeDispatchId) return;
    const q = query(
      collection(db, "dispatch_requests"),
      where("customerId", "==", user.uid),
      where("status", "==", "searching")
    );
    const unsub = onSnapshot(q, (snap) => {
      if (!snap.empty) {
        const latest = snap.docs[0];
        const d = latest.data();
        if (!d.expiresAt || new Date(d.expiresAt).getTime() > Date.now()) {
          setActiveDispatchId(latest.id);
          setDispatchData({ id: latest.id, ...d });
          if (typeof d.latitude === "number" && typeof d.longitude === "number") {
            setCustomerCoords({ lat: d.latitude, lng: d.longitude });
          }
          if (d.address) setAddress(d.address);
        }
      }
    });
    return () => unsub();
  }, [user?.uid, trackBookingId, activeDispatchId]);

  // Listen to active dispatch document
  useEffect(() => {
    if (!activeDispatchId) return;
    const unsub = onSnapshot(doc(db, "dispatch_requests", activeDispatchId), (snap) => {
      if (!snap.exists()) return;
      const data = { id: snap.id, ...snap.data() } as any;
      setDispatchData(data);

      if (
        prevDispatchStatusRef.current === "searching" &&
        data.status === "matched"
      ) {
        playNotificationChime();
      }
      prevDispatchStatusRef.current = data.status;

      if (data.status === "matched" && data.bookingId) {
        setMatchedBookingId(data.bookingId);
      }
    });
    return () => unsub();
  }, [activeDispatchId]);

  // Listen to matched booking for live status + live provider coordinates
  useEffect(() => {
    if (!matchedBookingId) return;
    const unsub = onSnapshot(doc(db, "bookings", matchedBookingId), (snap) => {
      if (snap.exists()) {
        const data = { id: snap.id, ...snap.data() } as any;
        setBookingData(data);
        if (typeof data.customerLat === "number" && typeof data.customerLng === "number") {
          setCustomerCoords({ lat: data.customerLat, lng: data.customerLng });
        }
        if (data.address) setAddress(data.address);
      }
    });
    return () => unsub();
  }, [matchedBookingId]);

  // Compute nearby online pros matching service & radius
  const selectedServiceName = service === "Other" ? customService || "Service" : service;
  const nearbyPros: NearbyProMarker[] = useMemo(() => {
    return approvedOnlinePros
      .map((p) => {
        const coords = resolveProviderCoordinates(p);
        if (!coords) return null;
        const dist = calculateDistanceKm(
          customerCoords.lat,
          customerCoords.lng,
          coords.lat,
          coords.lng
        );
        if (dist > radiusKm) return null;

        // Soft category match check (if they offer the keyword, or general)
        const offered = (p.servicesOffered || "").toLowerCase();
        const key = selectedServiceName.toLowerCase().replace(/s$/, "");
        const matchesService =
          service === "Other" ||
          !offered ||
          offered.includes(key) ||
          offered.includes("repair");

        if (!matchesService) return null;

        return {
          id: p.id,
          name: p.businessName || `${p.firstName || ""} ${p.lastName || ""}`.trim() || "Verified Pro",
          lat: coords.lat,
          lng: coords.lng,
        };
      })
      .filter((x): x is NearbyProMarker => x !== null);
  }, [approvedOnlinePros, customerCoords, radiusKm, selectedServiceName, service]);

  const handleUseMyGps = async () => {
    setLocating(true);
    setError("");
    try {
      const coords = await getCurrentBrowserLocation();
      setCustomerCoords(coords);
      const area = await reverseGeocodeKenya(coords.lat, coords.lng);
      setAddress(area);
    } catch (err: any) {
      setError(err?.message || "Unable to get your GPS location.");
    } finally {
      setLocating(false);
    }
  };

  const handleFindTypedAddress = async () => {
    if (!address.trim()) return;
    setLocating(true);
    setError("");
    try {
      const coords = await geocodeKenyaAddress(address.trim());
      if (coords) {
        setCustomerCoords(coords);
      } else {
        setError("Could not pinpoint that address in Kenya. Try a well-known town/estate or tap directly on the map.");
      }
    } finally {
      setLocating(false);
    }
  };

  const handleMapPick = async (coords: Coordinates) => {
    if (activeDispatchId || matchedBookingId) return;
    setCustomerCoords(coords);
    const area = await reverseGeocodeKenya(coords.lat, coords.lng).catch(() => "");
    if (area) setAddress(area);
  };

  const handleLaunchDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      router.push("/login");
      return;
    }
    if (!address.trim()) {
      setError("Please enter or pin your location in Kenya.");
      return;
    }
    setError("");
    setSubmitting(true);

    try {
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString(); // 10 min window
      const docRef = await addDoc(collection(db, "dispatch_requests"), {
        customerId: user.uid,
        customerName: user.displayName || user.email || "Customer",
        customerEmail: user.email || "",
        service: selectedServiceName,
        address: address.trim(),
        notes: notes.trim() || "Immediate assistance requested",
        budget: budget ? Number(budget) : null,
        currency: "KES",
        latitude: customerCoords.lat,
        longitude: customerCoords.lng,
        radiusKm,
        status: "searching",
        expiresAt,
        createdAt: new Date().toISOString(),
        serverCreatedAt: serverTimestamp(),
      });

      prevDispatchStatusRef.current = "searching";
      setActiveDispatchId(docRef.id);
    } catch (err: any) {
      setError(err?.message || "Failed to send instant request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelDispatch = async () => {
    if (!activeDispatchId) return;
    try {
      await updateDoc(doc(db, "dispatch_requests", activeDispatchId), {
        status: "cancelled",
        updatedAt: new Date().toISOString(),
      });
      setActiveDispatchId(null);
      setDispatchData(null);
    } catch (err) {
      console.error("Cancel dispatch error:", err);
    }
  };

  // Determine live provider coordinates when matched / tracking booking
  const liveProviderCoords: Coordinates | null = useMemo(() => {
    if (
      bookingData &&
      typeof bookingData.providerLat === "number" &&
      typeof bookingData.providerLng === "number"
    ) {
      return { lat: bookingData.providerLat, lng: bookingData.providerLng };
    }
    if (
      dispatchData?.status === "matched" &&
      typeof dispatchData.providerLat === "number" &&
      typeof dispatchData.providerLng === "number"
    ) {
      return { lat: dispatchData.providerLat, lng: dispatchData.providerLng };
    }
    return null;
  }, [bookingData, dispatchData]);

  const liveDistanceKm = useMemo(() => {
    if (!liveProviderCoords || !customerCoords) return null;
    return calculateDistanceKm(
      customerCoords.lat,
      customerCoords.lng,
      liveProviderCoords.lat,
      liveProviderCoords.lng
    );
  }, [liveProviderCoords, customerCoords]);

  const isSearching = dispatchData?.status === "searching";
  const isMatched = Boolean(bookingData || dispatchData?.status === "matched");

  return (
    <div className="min-h-screen bg-secondary-50 flex flex-col">
      <Navbar />

      <div className="max-w-7xl mx-auto w-full px-4 py-6 flex-1 flex flex-col gap-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/search"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary-500 hover:text-primary-600 mb-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Browse
            </Link>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-secondary-900 flex items-center gap-2">
              <span className="inline-flex w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
              Instant Pro Dispatch (Kenya)
            </h1>
            <p className="text-sm text-secondary-500">
              Drop your pin anywhere in Kenya and get matched live with the closest online verified pro.
            </p>
          </div>
        </div>

        {/* Main Split Layout: Request / Tracker Panel + Interactive Kenya Map */}
        <div className="grid lg:grid-cols-12 gap-6 items-start flex-1">
          {/* LEFT PANEL (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            {/* STATE 3: MATCHED / LIVE TRACKING */}
            {isMatched ? (
              <Card className="border-emerald-200 shadow-lg overflow-hidden bg-white">
                <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-4 text-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-white shrink-0" />
                      <span className="font-extrabold text-base">
                        {bookingData?.status === "en_route"
                          ? "Pro is On The Way!"
                          : bookingData?.status === "in_progress"
                          ? "Service In Progress"
                          : bookingData?.status === "completed"
                          ? "Service Completed!"
                          : "Matched With Nearby Pro!"}
                      </span>
                    </div>
                    {liveDistanceKm !== null && (
                      <span className="px-2.5 py-1 rounded-full bg-white/20 text-xs font-bold backdrop-blur-xs">
                        {formatDistance(liveDistanceKm)} • ~{estimateTravelMinutes(liveDistanceKm)}m
                      </span>
                    )}
                  </div>
                </div>

                <CardContent className="p-5 space-y-5">
                  {/* Matched Provider Summary */}
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-primary-100 text-primary-700 font-bold text-xl flex items-center justify-center overflow-hidden relative shrink-0 border border-primary-200">
                      {dispatchData?.providerPhoto ? (
                        <Image
                          src={dispatchData.providerPhoto}
                          alt="Pro"
                          fill
                          className="object-cover"
                        />
                      ) : (
                        (
                          bookingData?.providerName ||
                          dispatchData?.providerName ||
                          "P"
                        )[0]?.toUpperCase()
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-bold text-lg text-secondary-900 truncate">
                        {bookingData?.providerName || dispatchData?.providerName}
                      </h3>
                      <p className="text-xs text-secondary-500 flex items-center gap-1">
                        <ShieldCheck className="w-3.5 h-3.5 text-primary-600" />
                        Verified • {bookingData?.service || dispatchData?.service}
                      </p>
                      {liveDistanceKm !== null && (
                        <p className="text-xs font-bold text-emerald-700 mt-1 flex items-center gap-1">
                          <Navigation className="w-3 h-3" />
                          {formatDistance(liveDistanceKm)} (~{estimateTravelMinutes(liveDistanceKm)} mins)
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Live Status Stepper */}
                  {bookingData && (
                    <BookingStatusStepper
                      status={bookingData.status}
                      paymentStatus={bookingData.paymentStatus}
                    />
                  )}

                  {/* Quick Actions */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-secondary-100">
                    {(bookingData?.providerId || dispatchData?.acceptedByProviderId) && (
                      <Link
                        href={`/chat?provider=${
                          bookingData?.providerId || dispatchData?.acceptedByProviderId
                        }`}
                        className="flex-1"
                      >
                        <Button variant="outline" className="w-full gap-1.5 text-xs">
                          <MessageSquare className="w-4 h-4" /> Live Chat
                        </Button>
                      </Link>
                    )}

                    {dispatchData?.providerPhone && (
                      <a href={`tel:${dispatchData.providerPhone}`} className="flex-1">
                        <Button variant="outline" className="w-full gap-1.5 text-xs">
                          <Phone className="w-4 h-4" /> Call Pro
                        </Button>
                      </a>
                    )}

                    {bookingData?.status === "completed" &&
                      bookingData?.paymentStatus !== "paid" && (
                        <Link href={`/payment/${bookingData.id}`} className="w-full">
                          <Button className="w-full bg-emerald-600 hover:bg-emerald-700 gap-2">
                            <CreditCard className="w-4 h-4" /> Pay{" "}
                            {formatCurrency(
                              Number(bookingData.amount || 0),
                              bookingData.currency || "KES"
                            )}
                          </Button>
                        </Link>
                      )}
                  </div>

                  <div className="flex items-center justify-between text-xs pt-2 border-t border-secondary-100">
                    <Link href="/dashboard" className="text-primary-600 font-semibold hover:underline">
                      Open in My Bookings →
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDispatchId(null);
                        setDispatchData(null);
                        setMatchedBookingId(null);
                        setBookingData(null);
                        if (trackBookingId) router.push("/instant-request");
                      }}
                      className="text-secondary-500 hover:text-secondary-800 font-medium"
                    >
                      New Request
                    </button>
                  </div>
                </CardContent>
              </Card>
            ) : isSearching ? (
              /* STATE 2: SEARCHING RADAR */
              <Card className="border-primary-200 shadow-lg bg-white overflow-hidden">
                <CardContent className="p-6 text-center space-y-5">
                  <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
                    <span className="absolute inset-0 rounded-full bg-emerald-400/30 animate-ping" />
                    <span className="absolute inset-3 rounded-full bg-emerald-400/40 animate-pulse" />
                    <div className="relative w-14 h-14 rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shadow-lg">
                      <Radar className="w-7 h-7 animate-spin" style={{ animationDuration: "4s" }} />
                    </div>
                  </div>

                  <div>
                    <h2 className="text-xl font-extrabold text-secondary-900">
                      Pinging Nearby {dispatchData?.service}...
                    </h2>
                    <p className="text-sm text-secondary-500 mt-1">
                      Alerted online pros within <strong>{dispatchData?.radiusKm || radiusKm} km</strong> of{" "}
                      <strong>{dispatchData?.address}</strong>.
                    </p>
                  </div>

                  <div className="bg-secondary-50 rounded-2xl p-4 text-left text-xs space-y-1.5 border border-secondary-200">
                    <div className="flex justify-between">
                      <span className="text-secondary-500">Service:</span>
                      <span className="font-bold text-secondary-900">{dispatchData?.service}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-secondary-500">Online pros in area:</span>
                      <span className="font-bold text-emerald-700">{nearbyPros.length} nearby</span>
                    </div>
                    {dispatchData?.budget && (
                      <div className="flex justify-between">
                        <span className="text-secondary-500">Offered Budget:</span>
                        <span className="font-bold text-primary-700">
                          {formatCurrency(Number(dispatchData.budget), "KES")}
                        </span>
                      </div>
                    )}
                  </div>

                  <p className="text-[11px] text-secondary-400">
                    Waiting for the first verified pro to accept... Your screen updates automatically.
                  </p>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleCancelDispatch}
                    className="w-full text-rose-600 border-rose-200 hover:bg-rose-50"
                  >
                    <X className="w-4 h-4 mr-1.5" /> Cancel Request
                  </Button>
                </CardContent>
              </Card>
            ) : (
              /* STATE 1: CONFIGURE INSTANT REQUEST */
              <Card className="bg-white shadow-lg border-secondary-200">
                <CardContent className="p-5 sm:p-6">
                  <form onSubmit={handleLaunchDispatch} className="space-y-4">
                    {error && (
                      <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{error}</span>
                      </div>
                    )}

                    {/* Service Category */}
                    <div>
                      <label className="text-xs font-bold uppercase tracking-wider text-secondary-500 block mb-1.5">
                        1. What Pro Do You Need?
                      </label>
                      <select
                        value={service}
                        onChange={(e) => setService(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-secondary-300 bg-white text-sm font-medium text-secondary-900 focus:outline-none focus:border-primary-500"
                      >
                        {DISPATCH_SERVICES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      {service === "Other" && (
                        <Input
                          value={customService}
                          onChange={(e) => setCustomService(e.target.value)}
                          placeholder="Specify service (e.g. Borehole repair, Solar tech)"
                          className="mt-2 h-10"
                          required
                        />
                      )}
                    </div>

                    {/* Location & GPS */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold uppercase tracking-wider text-secondary-500">
                          2. Your Location in Kenya
                        </label>
                        <button
                          type="button"
                          onClick={handleUseMyGps}
                          disabled={locating}
                          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:text-emerald-800"
                        >
                          <Crosshair className={`w-3.5 h-3.5 ${locating ? "animate-spin" : ""}`} />
                          {locating ? "Locating..." : "Use My GPS"}
                        </button>
                      </div>
                      <div className="flex gap-2">
                        <Input
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="e.g. Kilimani, Nairobi"
                          className="h-11"
                          required
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={handleFindTypedAddress}
                          disabled={locating}
                          className="h-11 shrink-0 px-3 text-xs"
                        >
                          Pin
                        </Button>
                      </div>
                      <p className="text-[11px] text-secondary-400 mt-1">
                        Tip: Click anywhere on the map to move your pin precisely.
                      </p>
                    </div>

                    {/* Search Radius */}
                    <div>
                      <label className="text-xs font-bold uppercase tracking-wider text-secondary-500 block mb-1.5">
                        3. Search Radius
                      </label>
                      <div className="grid grid-cols-4 gap-2">
                        {[5, 10, 20, 50].map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRadiusKm(r)}
                            className={`py-2 rounded-xl text-xs font-bold border transition-all ${
                              radiusKm === r
                                ? "bg-primary-600 text-white border-primary-600 shadow-xs"
                                : "bg-white text-secondary-700 border-secondary-200 hover:border-primary-400"
                            }`}
                          >
                            {r} km
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Budget & Notes */}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold uppercase tracking-wider text-secondary-500 block mb-1.5">
                          Offer Budget (KES)
                        </label>
                        <Input
                          type="number"
                          value={budget}
                          onChange={(e) => setBudget(e.target.value)}
                          placeholder="e.g. 2500 (Optional)"
                          className="h-10"
                        />
                      </div>
                      <div className="flex items-end">
                        <div className="w-full p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                          <span>
                            {nearbyPros.length} online {selectedServiceName.toLowerCase()} within {radiusKm} km
                          </span>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold uppercase tracking-wider text-secondary-500 block mb-1.5">
                        Brief Description of Problem
                      </label>
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        rows={2}
                        placeholder="e.g. Kitchen sink leaking urgently, need someone ASAP..."
                        className="w-full rounded-xl border border-secondary-300 px-3.5 py-2.5 text-sm focus:outline-none focus:border-primary-500 resize-none"
                      />
                    </div>

                    <Button
                      type="submit"
                      size="lg"
                      isLoading={submitting}
                      className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 font-bold shadow-lg shadow-emerald-600/20"
                    >
                      <Sparkles className="w-4 h-4 mr-2" />
                      {user ? "⚡ Request Nearest Pro Now" : "Log In to Request Pro"}
                    </Button>
                  </form>
                </CardContent>
              </Card>
            )}
          </div>

          {/* RIGHT PANEL: INTERACTIVE KENYA MAP (7 cols) */}
          <div className="lg:col-span-7 h-[420px] sm:h-[540px] lg:h-[620px]">
            <LiveDispatchMap
              customerLocation={customerCoords}
              providerLocation={liveProviderCoords}
              providerName={bookingData?.providerName || dispatchData?.providerName || "Matched Pro"}
              radiusKm={radiusKm}
              nearbyPros={nearbyPros}
              allowPick={!isSearching && !isMatched}
              onPickLocation={handleMapPick}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function InstantRequestPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-secondary-50 flex items-center justify-center">
          <div className="w-10 h-10 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <InstantRequestContent />
    </Suspense>
  );
}
