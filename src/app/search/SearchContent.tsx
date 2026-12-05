"use client";

import { useState, useCallback, useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { db } from "@/lib/firebase/client";
import {
  collection, query, where, getDocs,
  doc, updateDoc, arrayUnion, arrayRemove, getDoc
} from "firebase/firestore";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import {
  Search, MapPin, Star, ShieldCheck, SlidersHorizontal, X, Heart,
  Zap, Wrench, SprayCan, GraduationCap, Camera, Car, Hammer,
  Paintbrush, Package, Scissors, Monitor, Home as HomeIcon, Award, Briefcase,
  Crosshair, Navigation, Clock
} from "lucide-react";
import {
  Coordinates,
  getCurrentBrowserLocation,
  resolveProviderCoordinates,
  resolveCoordinatesFromText,
  calculateDistanceKm,
  formatDistance,
  estimateTravelMinutes,
} from "@/lib/geo";
import { formatCurrency } from "@/lib/currencies";
import Link from "next/link";
import Image from "next/image";
import Navbar from "@/components/layout/Navbar";
import { useAuth } from "@/lib/contexts/AuthContext";
import dynamic from "next/dynamic";
import { onSnapshot } from "firebase/firestore";
import { ProviderGridSkeleton } from "@/components/ui/ProviderCardSkeleton";
import { ProviderPresenceBadge } from "@/components/provider/ProviderPresenceBadge";

const ProviderMap = dynamic(() => import("@/components/search/ProviderMap"), {
  ssr: false,
  loading: () => <div className="h-[600px] w-full bg-secondary-100 animate-pulse rounded-2xl" />
});

interface Provider {
  id: string;
  businessName: string;
  firstName: string;
  lastName: string;
  servicesOffered: string;
  location: string;
  hourlyRate: string;
  photoURL?: string;
  rating?: number;
  reviewCount?: number;
  isVerified?: boolean;
  status: string;
  description?: string;
  trustScore?: number;
  isOnline?: boolean;
  lastSeen?: any;
  availability?: any;
  latitude?: number;
  longitude?: number;
  currency?: string;
  distanceKm?: number;
}

const TODAY_KEY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date().getDay()];

function isProviderAvailableToday(provider: Provider): boolean {
  if (provider.availability?.isAcceptingBookings === false) return false;
  const workingDays = provider.availability?.workingDays;
  if (Array.isArray(workingDays) && workingDays.length > 0) {
    return workingDays.includes(TODAY_KEY);
  }
  return ["Mon", "Tue", "Wed", "Thu", "Fri"].includes(TODAY_KEY);
}

const CATEGORIES = [
  { name: "All", slug: "", icon: null },
  { name: "Electricians", slug: "Electricians", icon: <Zap className="w-4 h-4" /> },
  { name: "Plumbers", slug: "Plumbers", icon: <Wrench className="w-4 h-4" /> },
  { name: "Cleaners", slug: "Cleaners", icon: <SprayCan className="w-4 h-4" /> },
  { name: "Tutors", slug: "Tutors", icon: <GraduationCap className="w-4 h-4" /> },
  { name: "Photographers", slug: "Photographers", icon: <Camera className="w-4 h-4" /> },
  { name: "Mechanics", slug: "Mechanics", icon: <Car className="w-4 h-4" /> },
  { name: "Carpenters", slug: "Carpenters", icon: <Hammer className="w-4 h-4" /> },
  { name: "Painters", slug: "Painters", icon: <Paintbrush className="w-4 h-4" /> },
  { name: "Movers", slug: "Movers", icon: <Package className="w-4 h-4" /> },
  { name: "Beauty", slug: "Beauty", icon: <Scissors className="w-4 h-4" /> },
  { name: "IT Specialists", slug: "IT", icon: <Monitor className="w-4 h-4" /> },
  { name: "Home Repair", slug: "HomeRepair", icon: <HomeIcon className="w-4 h-4" /> },
];

export default function SearchContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user } = useAuth();

  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [locationQuery, setLocationQuery] = useState(searchParams.get("location") || "");
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get("q") || "");
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [availableTodayOnly, setAvailableTodayOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"nearest" | "rating" | "price_asc" | "price_desc" | "reviews" | "name">(
    searchParams.get("nearMe") === "true" ? "nearest" : "rating"
  );
  const [userLocation, setUserLocation] = useState<Coordinates | null>(null);
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [minRating, setMinRating] = useState(0);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [savedProviders, setSavedProviders] = useState<string[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showMap, setShowMap] = useState(false);
  const [dynamicCategories, setDynamicCategories] = useState<{name: string, slug: string}[]>([]);

  // Load real-time categories from settings
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "platform_settings", "homepage"), (docSnap) => {
      if (docSnap.exists() && docSnap.data().exploreCategories) {
        setDynamicCategories([{name: "All", slug: ""}, ...docSnap.data().exploreCategories]);
      } else {
        setDynamicCategories(CATEGORIES.map(c => ({ name: c.name, slug: c.slug })));
      }
    });
    return () => unsub();
  }, []);

  // Load saved providers for the current user
  useEffect(() => {
    if (!user?.uid) return;
    getDoc(doc(db, "users", user.uid)).then((snap) => {
      if (snap.exists()) {
        setSavedProviders(snap.data().savedProviders || []);
      }
    });
  }, [user?.uid]);

  const fetchProviders = useCallback(async () => {
    setLoading(true);
    try {
      const snapshot = await getDocs(
        query(collection(db, "providers"), where("status", "==", "Approved"))
      );
      let results: Provider[] = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data() as Omit<Provider, "id">
      }));

      const search = searchQuery.toLowerCase().trim();
      const location = locationQuery.toLowerCase().trim();

      if (search) {
        results = results.filter(p =>
          p.businessName?.toLowerCase().includes(search) ||
          p.servicesOffered?.toLowerCase().includes(search) ||
          p.firstName?.toLowerCase().includes(search) ||
          p.lastName?.toLowerCase().includes(search) ||
          p.description?.toLowerCase().includes(search)
        );
      }
      if (location) {
        results = results.filter(p => p.location?.toLowerCase().includes(location));
      }
      if (onlineOnly) results = results.filter(p => p.isOnline);
      if (availableTodayOnly) results = results.filter(p => isProviderAvailableToday(p));
      if (verifiedOnly) results = results.filter(p => p.isVerified);
      if (minRating > 0) results = results.filter(p => (p.rating || 0) >= minRating);
      if (maxPrice) results = results.filter(p => Number(p.hourlyRate) <= Number(maxPrice));
      if (minPrice) results = results.filter(p => Number(p.hourlyRate) >= Number(minPrice));

      // Resolve reference point for distance calculation (GPS if active, otherwise location query)
      const referencePoint =
        userLocation ||
        (location ? resolveCoordinatesFromText(location) : null);

      if (referencePoint) {
        results = results.map(p => {
          const coords = resolveProviderCoordinates(p);
          if (!coords) return p;
          return {
            ...p,
            distanceKm: calculateDistanceKm(
              referencePoint.lat,
              referencePoint.lng,
              coords.lat,
              coords.lng
            ),
          };
        });
      }

      // Dynamic sorting
      if (sortBy === "nearest") {
        results.sort((a, b) => {
          const da = typeof a.distanceKm === "number" ? a.distanceKm : 99999;
          const dbDist = typeof b.distanceKm === "number" ? b.distanceKm : 99999;
          if (da !== dbDist) return da - dbDist;
          return (b.rating || 0) - (a.rating || 0);
        });
      } else if (sortBy === "rating") {
        results.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      } else if (sortBy === "price_asc") {
        results.sort((a, b) => (Number(a.hourlyRate) || 0) - (Number(b.hourlyRate) || 0));
      } else if (sortBy === "price_desc") {
        results.sort((a, b) => (Number(b.hourlyRate) || 0) - (Number(a.hourlyRate) || 0));
      } else if (sortBy === "reviews") {
        results.sort((a, b) => (b.reviewCount || 0) - (a.reviewCount || 0));
      } else if (sortBy === "name") {
        results.sort((a, b) => (a.businessName || a.firstName || "").localeCompare(b.businessName || b.firstName || ""));
      }

      setProviders(results);
    } catch (err) {
      console.error(err);
      setProviders([]);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, locationQuery, verifiedOnly, onlineOnly, availableTodayOnly, minRating, maxPrice, minPrice, sortBy, userLocation]);

  const handleUseNearMe = useCallback(async () => {
    setLocatingGps(true);
    setGpsError(null);
    try {
      const coords = await getCurrentBrowserLocation();
      setUserLocation(coords);
      setLocationQuery("");
      setSortBy("nearest");
    } catch (err: any) {
      setGpsError(err?.message || "Could not access GPS location.");
    } finally {
      setLocatingGps(false);
    }
  }, []);

  useEffect(() => {
    if (searchParams.get("nearMe") === "true" && !userLocation) {
      handleUseNearMe();
    }
  }, [searchParams, userLocation, handleUseNearMe]);

  useEffect(() => { fetchProviders(); }, [fetchProviders]);

  const handleSearch = () => {
    const params = new URLSearchParams();
    if (searchQuery) params.set("q", searchQuery);
    if (locationQuery) params.set("location", locationQuery);
    router.push(`/search?${params.toString()}`);
  };

  const handleCategoryClick = (slug: string) => {
    setSelectedCategory(slug);
    setSearchQuery(slug);
  };

  const toggleSave = async (providerId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user?.uid) { router.push("/login"); return; }
    setSavingId(providerId);
    try {
      const userRef = doc(db, "users", user.uid);
      const isSaved = savedProviders.includes(providerId);
      await updateDoc(userRef, {
        savedProviders: isSaved ? arrayRemove(providerId) : arrayUnion(providerId)
      });
      setSavedProviders(prev =>
        isSaved ? prev.filter(id => id !== providerId) : [...prev, providerId]
      );
    } catch (err) {
      console.error("Error toggling save:", err);
    } finally {
      setSavingId(null);
    }
  };

  const activeFilters = verifiedOnly || onlineOnly || availableTodayOnly || !!userLocation || minRating > 0 || !!maxPrice || !!minPrice || sortBy !== "rating";

  const resetAllFilters = () => {
    setVerifiedOnly(false);
    setOnlineOnly(false);
    setAvailableTodayOnly(false);
    setUserLocation(null);
    setGpsError(null);
    setMinRating(0);
    setMaxPrice("");
    setMinPrice("");
    setSortBy("rating");
    setSearchQuery("");
    setLocationQuery("");
  };

  return (
    <div className="min-h-screen bg-secondary-50">
      <Navbar />

      {/* Search Header Bar */}
      <div className="bg-white border-b sticky top-20 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="flex-1 relative flex items-center bg-white rounded-xl border border-secondary-200 hover:border-primary-400 focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20 transition-all">
              <Search className="absolute left-4 w-5 h-5 text-secondary-400 pointer-events-none" />
              <Input
                id="search-input"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handleSearch()}
                placeholder="Search by service, provider name..."
                className="border-0 shadow-none focus-visible:ring-0 pl-12 bg-transparent h-12"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery("")} className="pr-3 text-secondary-400 hover:text-secondary-700">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="flex-1 relative flex items-center bg-white rounded-xl border border-secondary-200 hover:border-primary-400 focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20 transition-all">
              <MapPin className="absolute left-4 w-5 h-5 text-secondary-400 pointer-events-none" />
              <Input
                id="location-input"
                value={locationQuery}
                onChange={e => {
                  setLocationQuery(e.target.value);
                  if (userLocation) setUserLocation(null);
                }}
                onKeyDown={e => e.key === "Enter" && handleSearch()}
                placeholder={userLocation ? "📍 Using your live GPS location" : "Estate, town or city in Kenya..."}
                className="border-0 shadow-none focus-visible:ring-0 pl-12 pr-28 bg-transparent h-12"
              />
              <button
                type="button"
                onClick={handleUseNearMe}
                disabled={locatingGps}
                className={`absolute right-2 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition-all border ${
                  userLocation
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                }`}
                title="Sort professionals by distance from your GPS location"
              >
                <Crosshair className={`w-3.5 h-3.5 ${locatingGps ? "animate-spin" : ""}`} />
                <span>{locatingGps ? "Locating..." : userLocation ? "Near Me ✓" : "Near Me"}</span>
              </button>
            </div>
            <Button id="search-btn" onClick={handleSearch} className="h-12 px-8">
              <Search className="w-4 h-4 mr-2" /> Search
            </Button>
            <Button variant="outline" className={`h-12 gap-2 ${activeFilters ? "border-primary-500 text-primary-700" : ""}`} onClick={() => setShowFilters(!showFilters)}>
              <SlidersHorizontal className="w-4 h-4" /> Filters
              {activeFilters && <span className="w-2 h-2 rounded-full bg-primary-600" />}
            </Button>
            <Button variant="outline" className={`h-12 gap-2 ${showMap ? "border-primary-500 text-primary-700 bg-primary-50" : ""}`} onClick={() => setShowMap(!showMap)}>
              <MapPin className="w-4 h-4" /> {showMap ? "List View" : "Map View"}
            </Button>
          </div>

          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-4 pt-4 border-t border-secondary-200 flex flex-wrap gap-3 sm:gap-6 items-end">
                  <div>
                    <label className="text-xs font-semibold text-secondary-500 uppercase tracking-wider block mb-2">Sort By</label>
                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      className="h-9 px-3 border border-secondary-300 rounded-lg text-sm bg-white text-secondary-800 focus:outline-none focus:border-primary-500 font-medium"
                    >
                      <option value="nearest">Nearest First 📍</option>
                      <option value="rating">Highest Rated ★</option>
                      <option value="price_asc">Price: Low to High</option>
                      <option value="price_desc">Price: High to Low</option>
                      <option value="reviews">Most Reviews</option>
                      <option value="name">Name: A to Z</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-secondary-500 uppercase tracking-wider block mb-2">Min Rating</label>
                    <div className="flex gap-2">
                      {[0, 3, 4, 4.5].map(r => (
                        <button key={r} onClick={() => setMinRating(r)}
                          className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${minRating === r ? "bg-primary-600 text-white border-primary-600" : "border-secondary-300 hover:border-primary-400 bg-white"}`}>
                          {r === 0 ? "Any" : `${r}★+`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-secondary-500 uppercase tracking-wider block mb-2">Price Range (KES/hr)</label>
                    <div className="flex gap-2 items-center">
                      <Input type="number" value={minPrice} onChange={e => setMinPrice(e.target.value)}
                        placeholder="Min" className="w-24 h-9 text-sm bg-white" />
                      <span className="text-secondary-400">–</span>
                      <Input type="number" value={maxPrice} onChange={e => setMaxPrice(e.target.value)}
                        placeholder="Max" className="w-24 h-9 text-sm bg-white" />
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <button id="verified-toggle" onClick={() => setVerifiedOnly(!verifiedOnly)}
                      className={`relative inline-flex h-6 w-11 rounded-full transition-colors ${verifiedOnly ? "bg-primary-600" : "bg-secondary-300"}`}>
                      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-md transform transition-transform mt-0.5 ${verifiedOnly ? "translate-x-5" : "translate-x-0.5"}`} />
                    </button>
                    <label className="text-sm font-medium flex items-center gap-1 cursor-pointer" onClick={() => setVerifiedOnly(!verifiedOnly)}>
                      <ShieldCheck className="w-4 h-4 text-primary-600" /> Verified Only
                    </label>
                  </div>
                  <div className="flex items-center gap-3">
                    <button id="online-toggle" onClick={() => setOnlineOnly(!onlineOnly)}
                      className={`relative inline-flex h-6 w-11 rounded-full transition-colors ${onlineOnly ? "bg-emerald-600" : "bg-secondary-300"}`}>
                      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-md transform transition-transform mt-0.5 ${onlineOnly ? "translate-x-5" : "translate-x-0.5"}`} />
                    </button>
                    <label className="text-sm font-medium flex items-center gap-1 cursor-pointer" onClick={() => setOnlineOnly(!onlineOnly)}>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Online Now Only
                    </label>
                  </div>
                  <div className="flex items-center gap-3">
                    <button id="today-toggle" onClick={() => setAvailableTodayOnly(!availableTodayOnly)}
                      className={`relative inline-flex h-6 w-11 rounded-full transition-colors ${availableTodayOnly ? "bg-teal-600" : "bg-secondary-300"}`}>
                      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow-md transform transition-transform mt-0.5 ${availableTodayOnly ? "translate-x-5" : "translate-x-0.5"}`} />
                    </button>
                    <label className="text-sm font-medium flex items-center gap-1 cursor-pointer" onClick={() => setAvailableTodayOnly(!availableTodayOnly)}>
                      <span className="w-2 h-2 rounded-full bg-teal-500" /> Available Today
                    </label>
                  </div>
                  <Button variant="ghost" size="sm" onClick={resetAllFilters}>
                    <X className="w-4 h-4 mr-1" /> Clear All
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 py-6 sm:py-8">
        {/* Mobile category horizontal scroll — hidden on lg where sidebar is visible */}
        <div className="lg:hidden mb-4 -mx-4 px-4 overflow-x-auto">
          <div className="flex gap-2 pb-2 whitespace-nowrap">
            {dynamicCategories.map(cat => (
              <button key={cat.slug} onClick={() => handleCategoryClick(cat.slug)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${selectedCategory === cat.slug ? "bg-primary-600 text-white border-primary-600" : "bg-white border-secondary-200 text-secondary-700 hover:border-primary-400"}`}>
                {cat.name}
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-6 sm:gap-8">
          {/* Sidebar */}
          <aside className="hidden lg:block w-56 shrink-0">
            <div className="bg-white rounded-2xl border border-secondary-200 p-4 sticky top-48 shadow-sm">
              <h3 className="font-bold text-secondary-900 mb-4 text-sm uppercase tracking-wider">Categories</h3>
              <div className="space-y-1 max-h-[60vh] overflow-y-auto pr-2 custom-scrollbar">
                {dynamicCategories.map(cat => {
                  const origCat = CATEGORIES.find(c => c.slug === cat.slug);
                  return (
                  <button key={cat.slug} onClick={() => handleCategoryClick(cat.slug)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors text-left ${selectedCategory === cat.slug ? "bg-primary-50 text-primary-700 border border-primary-200" : "hover:bg-secondary-50 text-secondary-700"}`}>
                    {origCat?.icon && <span className={selectedCategory === cat.slug ? "text-primary-600" : "text-secondary-400"}>{origCat.icon}</span>}
                    {cat.name}
                  </button>
                  );
                })}
              </div>
              {user && (
                <div className="mt-4 pt-4 border-t border-secondary-100">
                  <Link href="/favorites">
                    <button className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600 hover:bg-rose-50 transition-colors">
                      <Heart className="w-4 h-4" /> My Favorites
                    </button>
                  </Link>
                </div>
              )}
            </div>
          </aside>

          {/* Results */}
          <div className="flex-1 min-w-0">
            {gpsError && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center justify-between">
                <span>{gpsError}</span>
                <button onClick={() => setGpsError(null)} className="text-amber-600 hover:text-amber-800"><X className="w-4 h-4" /></button>
              </div>
            )}

            {/* Uber-Style Instant Match Callout */}
            <div className="mb-6 bg-gradient-to-r from-emerald-600 via-teal-600 to-primary-600 rounded-2xl p-4 sm:p-5 text-white shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-white/15 backdrop-blur-xs flex items-center justify-center shrink-0">
                  <Navigation className="w-5 h-5 text-white animate-pulse" />
                </div>
                <div>
                  <h3 className="font-bold text-sm sm:text-base">Need a pro right now? Try Instant Dispatch</h3>
                  <p className="text-xs text-white/90">Broadcast your location once and let the closest online verified pro in Kenya accept immediately.</p>
                </div>
              </div>
              <Link href={`/instant-request${searchQuery ? `?service=${encodeURIComponent(searchQuery)}` : ""}`} className="shrink-0">
                <Button className="bg-white text-emerald-800 hover:bg-emerald-50 font-bold text-xs h-9 px-4 w-full sm:w-auto">
                  ⚡ Find Nearest Pro Now
                </Button>
              </Link>
            </div>

            <div className="flex items-center justify-between mb-6">
              <p className="text-secondary-500 font-medium">
                {loading ? "Searching..." : `${providers.length} professional${providers.length !== 1 ? "s" : ""} found`}
              </p>
              {user && (
                <Link href="/favorites" className="flex items-center gap-1.5 text-sm text-rose-600 hover:text-rose-700 font-medium transition-colors">
                  <Heart className="w-4 h-4 fill-rose-100 stroke-rose-600" />
                  Saved ({savedProviders.length})
                </Link>
              )}
            </div>

            {loading ? (
              <ProviderGridSkeleton count={6} />
            ) : providers.length === 0 ? (
              <div className="text-center py-20 border-2 border-dashed border-secondary-200 rounded-3xl bg-white p-8">
                <div className="w-16 h-16 bg-secondary-100 rounded-full flex items-center justify-center mx-auto mb-4 text-secondary-400">
                  <Search className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-secondary-800">No professionals found</h3>
                <p className="text-secondary-500 text-sm mt-1 max-w-md mx-auto">
                  We couldn&apos;t find any verified service providers matching your exact search criteria or filters.
                </p>
                <div className="flex flex-wrap justify-center gap-3 mt-6">
                  <Button onClick={resetAllFilters} className="gap-2">
                    <X className="w-4 h-4" /> Reset All Filters
                  </Button>
                  <Link href="/online-jobs">
                    <Button variant="outline" className="gap-2">
                      <Briefcase className="w-4 h-4" /> Post a Job Request
                    </Button>
                  </Link>
                </div>
              </div>
            ) : showMap ? (
              <div className="h-[700px] w-full relative z-0">
                <ProviderMap providers={providers} userLocation={userLocation} />
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
                {providers.map((provider, i) => {
                  const isSaved = savedProviders.includes(provider.id);
                  const trustScore = provider.trustScore || Math.min(95, 60 + (provider.reviewCount || 0) * 2 + (provider.isVerified ? 15 : 0));
                  return (
                    <motion.div key={provider.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                      <Link href={`/provider/${provider.id}`}>
                        <Card className="overflow-hidden cursor-pointer group hover:shadow-xl transition-all duration-300 h-full bg-white">
                          <div className="h-40 bg-gradient-to-br from-primary-100 to-indigo-100 relative flex items-center justify-center">
                            {provider.photoURL ? (
                              <Image src={provider.photoURL} alt={provider.businessName} fill className="object-cover group-hover:scale-105 transition-transform duration-500" />
                            ) : (
                              <div className="w-16 h-16 rounded-full bg-white/80 flex items-center justify-center">
                                <span className="text-3xl font-bold text-primary-600">
                                  {(provider.businessName || provider.firstName || "?")[0].toUpperCase()}
                                </span>
                              </div>
                            )}
                            {/* Verified badge */}
                            {provider.isVerified && (
                              <div className="absolute top-3 left-3 bg-primary-600/90 text-white px-2 py-0.5 rounded-md flex items-center gap-1 text-xs font-semibold">
                                <ShieldCheck className="w-3 h-3" /> Verified
                              </div>
                            )}
                            {/* Rating badge */}
                            {provider.rating && (
                              <div className="absolute top-3 right-12 bg-white/90 px-2 py-0.5 rounded-md flex items-center gap-1 text-xs font-semibold shadow">
                                <Star className="w-3 h-3 text-yellow-500 fill-yellow-500" />
                                {provider.rating.toFixed(1)}
                              </div>
                            )}
                            {/* Online Now / Active Presence Indicator & Available Today */}
                            <div className="absolute bottom-3 left-3 flex items-center gap-1.5 flex-wrap">
                              <ProviderPresenceBadge isOnline={provider.isOnline} lastSeen={provider.lastSeen} />
                              {isProviderAvailableToday(provider) && (
                                <span className="bg-white/95 backdrop-blur-xs text-teal-800 text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm border border-teal-200 flex items-center gap-1">
                                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" /> Today
                                </span>
                              )}
                            </div>
                            {/* Favorite button */}
                            <button
                              id={`save-${provider.id}`}
                              onClick={(e) => toggleSave(provider.id, e)}
                              disabled={savingId === provider.id}
                              className="absolute top-3 right-3 w-8 h-8 bg-white/90 rounded-full flex items-center justify-center shadow hover:scale-110 transition-transform"
                            >
                              <Heart className={`w-4 h-4 transition-colors ${isSaved ? "fill-rose-500 stroke-rose-500" : "stroke-secondary-400"}`} />
                            </button>
                          </div>
                          <CardContent className="p-5">
                            <h3 className="font-bold text-secondary-900 group-hover:text-primary-600 transition-colors truncate">
                              {provider.businessName || `${provider.firstName} ${provider.lastName}`}
                            </h3>
                            <p className="text-sm text-secondary-500 mt-0.5 truncate">{provider.servicesOffered}</p>
                            <div className="flex items-center flex-wrap gap-3 mt-2 text-xs text-secondary-400">
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3" />{provider.location || "Kenya"}
                              </span>
                              {typeof provider.distanceKm === "number" && (
                                <span className="flex items-center gap-1 text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-bold">
                                  <Navigation className="w-3 h-3" /> {formatDistance(provider.distanceKm)}
                                  <span className="text-emerald-400">•</span>
                                  <Clock className="w-2.5 h-2.5" /> ~{estimateTravelMinutes(provider.distanceKm)}m
                                </span>
                              )}
                              <span className="flex items-center gap-1 text-green-600 font-semibold">
                                <Award className="w-3 h-3" />{trustScore}/100
                              </span>
                            </div>
                            <div className="flex items-center justify-between mt-3">
                              {provider.hourlyRate && (
                                <span className="font-bold text-primary-700">{formatCurrency(Number(provider.hourlyRate), provider.currency || "KES")}/hr</span>
                              )}
                              {provider.reviewCount ? (
                                <span className="text-xs text-secondary-400">{provider.reviewCount} review{provider.reviewCount !== 1 ? "s" : ""}</span>
                              ) : null}
                            </div>
                            <Button className="w-full mt-4" size="sm" variant="outline">View Profile</Button>
                          </CardContent>
                        </Card>
                      </Link>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
