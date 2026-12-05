"use client";

import { useEffect, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Circle,
  CircleMarker,
  Polyline,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { KENYA_DEFAULT_CENTER, Coordinates, getApproximateCoordinates } from "@/lib/geo";

const CustomerIcon = L.icon({
  iconUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.7.1/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

const ProDivIcon = L.divIcon({
  className: "custom-pro-pin",
  html: `<div style="background:#059669;color:white;border:3px solid white;border-radius:9999px;width:36px;height:36px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;box-shadow:0 4px 14px rgba(5,150,105,0.5);">🛠️</div>`,
  iconSize: [36, 36],
  iconAnchor: [18, 18],
});

function MapViewController({
  customerCoords,
  providerCoords,
}: {
  customerCoords: Coordinates;
  providerCoords?: Coordinates | null;
}) {
  const map = useMap();
  useEffect(() => {
    if (providerCoords) {
      const bounds = L.latLngBounds(
        [customerCoords.lat, customerCoords.lng],
        [providerCoords.lat, providerCoords.lng]
      );
      map.fitBounds(bounds, { padding: [55, 55], maxZoom: 15, animate: true });
    } else {
      map.setView([customerCoords.lat, customerCoords.lng], 13, { animate: true });
    }
  }, [customerCoords.lat, customerCoords.lng, providerCoords?.lat, providerCoords?.lng, map]);
  return null;
}

function ClickHandler({
  enabled,
  onPick,
}: {
  enabled: boolean;
  onPick?: (coords: Coordinates) => void;
}) {
  useMapEvents({
    click(e) {
      if (enabled && onPick) {
        onPick({ lat: e.latlng.lat, lng: e.latlng.lng });
      }
    },
  });
  return null;
}

export interface NearbyProMarker {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

interface LiveDispatchMapProps {
  customerLocation: Coordinates | null;
  providerLocation?: Coordinates | null;
  providerName?: string;
  radiusKm?: number;
  nearbyPros?: NearbyProMarker[];
  allowPick?: boolean;
  onPickLocation?: (coords: Coordinates) => void;
}

export default function LiveDispatchMap({
  customerLocation,
  providerLocation,
  providerName = "Matched Pro",
  radiusKm = 10,
  nearbyPros = [],
  allowPick = false,
  onPickLocation,
}: LiveDispatchMapProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <div className="h-full w-full bg-secondary-100 animate-pulse rounded-2xl" />;
  }

  const center = customerLocation || KENYA_DEFAULT_CENTER;

  return (
    <div className="h-full w-full rounded-2xl overflow-hidden border border-secondary-200 shadow-sm relative z-0">
      <MapContainer
        center={[center.lat, center.lng]}
        zoom={13}
        className="w-full h-full"
      >
        <MapViewController
          customerCoords={center}
          providerCoords={providerLocation}
        />
        <ClickHandler enabled={allowPick} onPick={onPickLocation} />

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
        />

        {/* Customer Location Pin */}
        {customerLocation && (
          <>
            {!providerLocation && (
              <Circle
                center={[customerLocation.lat, customerLocation.lng]}
                radius={radiusKm * 1000}
                pathOptions={{
                  color: "#059669",
                  fillColor: "#10b981",
                  fillOpacity: 0.08,
                  weight: 1.5,
                  dashArray: "6 6",
                }}
              />
            )}
            <Marker position={[customerLocation.lat, customerLocation.lng]} icon={CustomerIcon}>
              <Popup>
                <div className="text-xs font-bold text-primary-700">
                  📍 Service Location {allowPick ? "(Click anywhere on map to move)" : ""}
                </div>
              </Popup>
            </Marker>
          </>
        )}

        {/* Ambient Online Providers before match */}
        {!providerLocation &&
          nearbyPros.map((pro) => {
            const approx = getApproximateCoordinates(pro.lat, pro.lng, pro.id);
            return (
              <CircleMarker
                key={pro.id}
                center={[approx.lat, approx.lng]}
                radius={7}
                pathOptions={{
                  color: "#ffffff",
                  fillColor: "#10b981",
                  fillOpacity: 0.9,
                  weight: 2,
                }}
              >
                <Popup>
                  <div className="text-xs font-semibold text-secondary-800">
                    🟢 {pro.name} (Online nearby)
                  </div>
                </Popup>
              </CircleMarker>
            );
          })}

        {/* Matched / En-Route Provider Live Pin & Line */}
        {providerLocation && (
          <>
            <Marker position={[providerLocation.lat, providerLocation.lng]} icon={ProDivIcon}>
              <Popup>
                <div className="text-xs font-bold text-emerald-700">
                  🛠️ {providerName}
                </div>
              </Popup>
            </Marker>
            {customerLocation && (
              <Polyline
                positions={[
                  [customerLocation.lat, customerLocation.lng],
                  [providerLocation.lat, providerLocation.lng],
                ]}
                pathOptions={{
                  color: "#2563eb",
                  weight: 3.5,
                  dashArray: "8 8",
                  opacity: 0.8,
                }}
              />
            )}
          </>
        )}
      </MapContainer>
    </div>
  );
}
