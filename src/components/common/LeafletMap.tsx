import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { GeofenceZone } from '../../types';

interface LeafletMapProps {
  zones: GeofenceZone[];
  userLat?: number;
  userLon?: number;
  interactive?: boolean;
  onLocationSelect?: (lat: number, lon: number) => void;
  height?: string;
  attendancePoints?: { id: string; latitude: number; longitude: number; label: string; detail: string }[];
  focusPointId?: string | null;
  focusRequest?: number;
  onAttendancePointSelect?: (id: string) => void;
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  zones,
  userLat,
  userLon,
  interactive = false,
  onLocationSelect,
  height = '360px',
  attendancePoints = [],
  focusPointId,
  focusRequest = 0,
  onAttendancePointSelect,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const attendanceMarkers = useRef(new Map<string, L.CircleMarker>());
  const [tilesReady, setTilesReady] = useState(false);
  const [tileError, setTileError] = useState(false);

  // Leaflet calculates tiles before flex/grid cards finish their layout.  A
  // resize observer keeps the map responsive without repeatedly rebuilding it.
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      requestAnimationFrame(() => mapInstanceRef.current?.invalidateSize({ animate: false }));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!mapContainerRef.current) return;

    // Primary center: primary zone or first zone or Cairo
    const primaryZone = zones.find((z) => z.isPrimary) || zones[0];
    const initialLat = userLat ?? (primaryZone ? primaryZone.latitude : 30.0351022);
    const initialLon = userLon ?? (primaryZone ? primaryZone.longitude : 31.2175823);

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: true,
      }).setView([initialLat, initialLon], 14);

      const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      });
      tiles.on('load', () => { setTilesReady(true); setTileError(false); });
      tiles.on('tileerror', () => setTileError(true));
      tiles.addTo(map);

      const markersGroup = L.layerGroup().addTo(map);
      markersGroupRef.current = markersGroup;
      mapInstanceRef.current = map;

      if (interactive && onLocationSelect) {
        map.on('click', (e: L.LeafletMouseEvent) => {
          onLocationSelect(e.latlng.lat, e.latlng.lng);
        });
      }
    }

    const map = mapInstanceRef.current;
    const group = markersGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    attendanceMarkers.current.clear();

    // Custom icons
    const officeIcon = L.divIcon({
      className: 'custom-office-pin',
      html: `<div style="background-color: #1e3a8a; color: white; border: 2px solid white; border-radius: 50%; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; font-size: 14px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.3);">🏢</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
    });

    const userIcon = L.divIcon({
      className: 'custom-user-pin',
      html: `<div style="background-color: #16a34a; color: white; border: 2px solid white; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; font-size: 12px; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.3);">📍</div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });

    // Render active geofence zones
    zones.forEach((zone) => {
      // Circle for 500m geofence radius
      L.circle([zone.latitude, zone.longitude], {
        radius: zone.radiusMeters,
        color: zone.isActive ? '#10b981' : '#94a3b8',
        fillColor: zone.isActive ? '#10b981' : '#94a3b8',
        fillOpacity: 0.15,
        weight: 2,
      }).addTo(group);

      // Office Center Marker
      const officePopup = document.createElement('div');
      const officeName = document.createElement('strong');
      officeName.textContent = zone.nameEn;
      const officeDetails = document.createElement('div');
      officeDetails.textContent = `${zone.nameAr} · ${zone.radiusMeters} m`;
      officePopup.append(officeName, officeDetails);
      L.marker([zone.latitude, zone.longitude], { icon: officeIcon })
        .bindPopup(officePopup)
        .addTo(group);
    });

    attendancePoints.forEach((point) => {
      const popup = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = point.label;
      const detail = document.createElement('div');
      detail.textContent = point.detail;
      popup.append(name, detail);
      const marker = L.circleMarker([point.latitude, point.longitude], { radius: 7, color: '#fff', weight: 2, fillColor: '#2563eb', fillOpacity: 0.95 }).bindPopup(popup).addTo(group);
      marker.on('click', () => onAttendancePointSelect?.(point.id));
      attendanceMarkers.current.set(point.id, marker);
    });

    // Render user location if provided
    if (userLat !== undefined && userLon !== undefined) {
      L.marker([userLat, userLon], { icon: userIcon })
        .bindPopup(`<b>Current Location</b><br/>Lat: ${userLat.toFixed(5)}, Lon: ${userLon.toFixed(5)}`)
        .addTo(group);

      // Draw dashed line to primary zone
      if (primaryZone) {
        L.polyline(
          [
            [userLat, userLon],
            [primaryZone.latitude, primaryZone.longitude],
          ],
          {
            color: '#3b82f6',
            dashArray: '5, 8',
            weight: 2,
          }
        ).addTo(group);
      }
    }

    requestAnimationFrame(() => map.invalidateSize({ animate: false }));
    const delayedInvalidate = window.setTimeout(() => map.invalidateSize({ animate: false }), 180);

    return () => window.clearTimeout(delayedInvalidate);
  }, [zones, userLat, userLon, interactive, onLocationSelect, attendancePoints, onAttendancePointSelect]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    attendanceMarkers.current.forEach((marker, id) => {
      marker.setRadius(id === focusPointId ? 11 : 7);
      marker.setStyle({ fillColor: id === focusPointId ? '#e11d48' : '#2563eb', weight: id === focusPointId ? 3 : 2 });
    });
    const marker = focusPointId ? attendanceMarkers.current.get(focusPointId) : undefined;
    if (!marker) { map.closePopup(); return; }
    marker.bringToFront();
    // Respect reduced-motion preferences and keep the popup visible during zoom.
    map.setView(marker.getLatLng(), 17, { animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches });
    marker.openPopup();
  }, [focusPointId, focusRequest, attendancePoints]);

  useEffect(() => () => { mapInstanceRef.current?.remove(); mapInstanceRef.current = null; markersGroupRef.current = null; attendanceMarkers.current.clear(); }, []);

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-200 shadow-inner" style={{ height, width: '100%' }}>
      <div ref={mapContainerRef} className="h-full w-full" />
      {!tilesReady && !tileError && <div className="pointer-events-none absolute inset-0 grid place-items-center bg-slate-50/80 text-xs font-semibold text-slate-500">Loading map…</div>}
      {tileError && <div className="absolute inset-0 grid place-items-center bg-slate-50/90 p-4 text-center"><div><p className="text-sm font-bold text-slate-700">Map tiles could not load</p><p className="mt-1 text-xs text-slate-500">Check your connection, then try again.</p><button type="button" onClick={() => { setTilesReady(false); setTileError(false); mapInstanceRef.current?.eachLayer((layer) => { if (layer instanceof L.TileLayer) layer.redraw(); }); }} className="mt-3 rounded-lg bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700">Retry map</button></div></div>}
    </div>
  );
};
