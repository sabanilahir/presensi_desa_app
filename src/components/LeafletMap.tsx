"use client";

import { useEffect, useRef } from "react";
import type LType from "leaflet";

export interface MapPin {
  id: string;
  label: string;
  subLabel?: string;
  latitude: number;
  longitude: number;
  color: "teal" | "amber" | "red" | "blue" | "slate";
  photoUrl?: string;
  timeText?: string;
  distanceText?: string;
  addressText?: string;
  noteText?: string;
  mapsUrl?: string;
}

interface LeafletMapProps {
  centerLat: number;
  centerLon: number;
  officeRadiusM?: number;
  officeName?: string;
  pins?: MapPin[];
  heightClass?: string;
  onSelectCoordinate?: (lat: number, lon: number) => void;
}

const COLOR_HEX: Record<MapPin["color"], string> = {
  teal: "#0f766e",
  amber: "#d97706",
  red: "#dc2626",
  blue: "#2563eb",
  slate: "#475569",
};

export default function LeafletMap({
  centerLat,
  centerLon,
  officeRadiusM = 100,
  officeName = "Kantor Kelurahan",
  pins = [],
  heightClass = "h-72",
  onSelectCoordinate,
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LType.Map | null>(null);
  const layerGroupRef = useRef<LType.LayerGroup | null>(null);

  useEffect(() => {
    let active = true;
    let mapInstance: LType.Map | null = null;

    async function initMap() {
      if (!containerRef.current) return;
      const L = (await import("leaflet")).default;
      if (!active || !containerRef.current) return;

      if (mapRef.current) {
        mapRef.current.stop();
        mapRef.current.remove();
        mapRef.current = null;
      }

      mapInstance = L.map(containerRef.current, {
        center: [centerLat, centerLon],
        zoom: 15,
        zoomAnimation: false,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap",
        maxZoom: 19,
      }).addTo(mapInstance);

      const group = L.layerGroup().addTo(mapInstance);
      mapRef.current = mapInstance;
      layerGroupRef.current = group;

      if (onSelectCoordinate) {
        mapInstance.on("click", (ev: LType.LeafletMouseEvent) => {
          onSelectCoordinate(
            Number(ev.latlng.lat.toFixed(6)),
            Number(ev.latlng.lng.toFixed(6))
          );
        });
      }

      renderLayers(L);
    }

    async function renderLayers(LModule?: typeof LType) {
      const L = LModule || (await import("leaflet")).default;
      const group = layerGroupRef.current;
      const map = mapRef.current;
      if (!group || !map) return;

      group.clearLayers();

      // Lingkaran radius Kantor Kelurahan
      L.circle([centerLat, centerLon], {
        radius: officeRadiusM,
        color: "#0f766e",
        fillColor: "#14b8a6",
        fillOpacity: 0.14,
        weight: 2,
      })
        .bindPopup(`<b>${officeName}</b><br/>Radius kantor: ${officeRadiusM} m`)
        .addTo(group);

      // Titik Kantor Kelurahan
      L.circleMarker([centerLat, centerLon], {
        radius: 8,
        color: "#ffffff",
        weight: 2,
        fillColor: "#0f766e",
        fillOpacity: 1,
      })
        .bindPopup(`<b>${officeName}</b><br/>${centerLat.toFixed(6)}, ${centerLon.toFixed(6)}`)
        .addTo(group);

      // Pin perangkat / posisi
      const boundsPoints: [number, number][] = [[centerLat, centerLon]];
      for (const pin of pins) {
        boundsPoints.push([pin.latitude, pin.longitude]);
        const hex = COLOR_HEX[pin.color];
        const popupHtml = `
          <div style="min-width:190px;font-family:sans-serif;font-size:12px">
            ${
              pin.photoUrl
                ? `<img src="${pin.photoUrl}" alt="Selfie" style="width:100%;height:110px;object-fit:cover;border-radius:6px;margin-bottom:6px"/>`
                : ""
            }
            <div style="font-weight:700;color:#0f172a">${pin.label}</div>
            ${pin.subLabel ? `<div style="color:#475569">${pin.subLabel}</div>` : ""}
            ${pin.timeText ? `<div style="margin-top:4px"><b>Waktu:</b> ${pin.timeText}</div>` : ""}
            ${pin.distanceText ? `<div><b>Jarak Kantor:</b> ${pin.distanceText}</div>` : ""}
            ${pin.addressText ? `<div><b>Alamat:</b> ${pin.addressText}</div>` : ""}
            ${pin.noteText ? `<div><b>Kegiatan:</b> ${pin.noteText}</div>` : ""}
            ${
              pin.mapsUrl
                ? `<a href="${pin.mapsUrl}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;color:#0369a1;font-weight:600">Buka Google Maps &rarr;</a>`
                : ""
            }
          </div>
        `;
        L.circleMarker([pin.latitude, pin.longitude], {
          radius: 9,
          color: "#ffffff",
          weight: 2,
          fillColor: hex,
          fillOpacity: 0.95,
        })
          .bindPopup(popupHtml)
          .addTo(group);
      }

      if (boundsPoints.length > 1) {
        map.fitBounds(boundsPoints, { padding: [32, 32], maxZoom: 16, animate: false });
      } else {
        map.setView([centerLat, centerLon], 15, { animate: false });
      }
    }

    initMap();

    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.stop();
        mapRef.current.remove();
        mapRef.current = null;
      }
    };
  }, [centerLat, centerLon, officeRadiusM, officeName, pins, onSelectCoordinate]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 z-0`}
    />
  );
}
