"use client";

import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, CircleMarker, Circle, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import Link from "next/link";
import { Star, Navigation, Clock } from "lucide-react";
import Image from "next/image";
import {
  KENYA_DEFAULT_CENTER,
  resolveProviderCoordinates,
  getApproximateCoordinates,
  formatDistance,
  estimateTravelMinutes,
  Coordinates,
} from "@/lib/geo";
import { formatCurrency } from "@/lib/currencies";

// Fix for default marker icon in Next.js/Leaflet
const DefaultIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});
L.Marker.prototype.options.icon = DefaultIcon;

interface Provider {
  id: string;
  businessName: string;
  firstName: string;
  lastName: string;
  servicesOffered: string;
  photoURL?: string;
  rating?: number;
  location?: string;
  hourlyRate?: string;
  currency?: string;
  latitude?: number;
  longitude?: number;
  distanceKm?: number;
  isOnline?: boolean;
}

function MapUpdater({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom, { animate: true });
  }, [center, zoom, map]);
  return null;
}

export default function ProviderMap({
  providers,
  userLocation,
  radiusKm = 10,
}: {
  providers: Provider[];
  userLocation?: Coordinates | null;
  radiusKm?: number;
}) {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted) {
    return <div className="h-full w-full bg-secondary-100 animate-pulse rounded-2xl" />;
  }

  // Center on customer GPS if available, otherwise Nairobi CBD, Kenya
  const center: [number, number] = userLocation
    ? [userLocation.lat, userLocation.lng]
    : [KENYA_DEFAULT_CENTER.lat, KENYA_DEFAULT_CENTER.lng];
  const zoom = userLocation ? 13 : 11;

  return (
    <div className="h-full w-full rounded-2xl overflow-hidden shadow-md border border-secondary-200 z-0 relative">
      <MapContainer center={center} zoom={zoom} className="w-full h-full">
        <MapUpdater center={center} zoom={zoom} />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
        />

        {/* Customer Current Location Pin + Radius */}
        {userLocation && (
          <>
            <Circle
              center={[userLocation.lat, userLocation.lng]}
              radius={radiusKm * 1000}
              pathOptions={{
                color: "#2563eb",
                fillColor: "#3b82f6",
                fillOpacity: 0.08,
                weight: 1.5,
                dashArray: "6 6",
              }}
            />
            <CircleMarker
              center={[userLocation.lat, userLocation.lng]}
              radius={9}
              pathOptions={{
                color: "#ffffff",
                fillColor: "#2563eb",
                fillOpacity: 1,
                weight: 3,
              }}
            >
              <Popup>
                <div className="text-xs font-bold text-primary-700 px-1 py-0.5">
                  📍 Your Location
                </div>
              </Popup>
            </CircleMarker>
          </>
        )}

        {/* Real Provider Pins (Privacy offset ~240m until booked) */}
        {providers.map((p) => {
          const baseCoords = resolveProviderCoordinates(p);
          if (!baseCoords) return null;
          const approx = getApproximateCoordinates(baseCoords.lat, baseCoords.lng, p.id);

          return (
            <Marker key={p.id} position={[approx.lat, approx.lng]}>
              <Popup className="rounded-xl overflow-hidden p-0">
                <div className="flex flex-col w-52">
                  {p.photoURL ? (
                    <div className="h-24 w-full relative">
                      <Image src={p.photoURL} alt="Provider" fill className="object-cover" />
                    </div>
                  ) : (
                    <div className="h-24 w-full bg-primary-100 flex items-center justify-center">
                      <span className="text-xl font-bold text-primary-600">
                        {(p.businessName || p.firstName || "?")[0].toUpperCase()}
                      </span>
                    </div>
                  )}
                  <div className="p-3">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <h4 className="font-bold text-sm truncate">
                        {p.businessName || `${p.firstName} ${p.lastName}`}
                      </h4>
                      {p.isOnline && (
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" title="Online Now" />
                      )}
                    </div>
                    <p className="text-xs text-secondary-500 truncate mb-1.5">{p.servicesOffered}</p>

                    {typeof p.distanceKm === "number" && (
                      <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded-md mb-2">
                        <Navigation className="w-3 h-3 shrink-0" />
                        <span>{formatDistance(p.distanceKm)}</span>
                        <span className="text-emerald-500">•</span>
                        <span className="flex items-center gap-0.5">
                          <Clock className="w-2.5 h-2.5" /> ~{estimateTravelMinutes(p.distanceKm)}m
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between items-center">
                      <span className="text-xs flex items-center">
                        <Star className="w-3 h-3 text-yellow-500 mr-0.5 fill-yellow-500" />{" "}
                        {p.rating?.toFixed(1) || "New"}
                      </span>
                      {p.hourlyRate && (
                        <span className="text-xs font-bold text-primary-600">
                          {formatCurrency(Number(p.hourlyRate), p.currency || "KES")}/hr
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/provider/${p.id}`}
                      className="block mt-2 text-center text-xs bg-primary-600 text-white py-1.5 rounded-md font-medium hover:bg-primary-700"
                    >
                      View Profile
                    </Link>
                  </div>
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
