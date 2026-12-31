import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Crosshair,
  ExternalLink,
  Layers,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Maximize2,
  MessageCircle,
  Minus,
  Navigation,
  Plus,
  Route,
  Search,
  Sparkles,
  Stethoscope,
  WifiOff,
  X,
} from 'lucide-react';
import type { Doctor, PlanPeriod } from '../types';
import { useWorkspace } from '../context/WorkspaceContext';
import { CardMolecularWatermark } from '../components/LuxuryBackdrop';
import luxuryMapArt from '../assets/images/luxury_map_art_1798722417439.jpg';
import {
  GPS_ACCURACY_GATE_M,
  buildDoctorWhatsAppText,
  extractExactCoords,
  formatDistanceKm,
  formatGpsAccuracy,
  getDoctorMapsUrl,
  getLocalToday,
  getWhatsAppUrl,
  haversineKm,
  isDoctorApproxPin,
  isDoctorExactPin,
  isShortMapsUrl,
  matchesSmartSearch,
  normalizeMapInput,
  parseLatLng,
  resolveShortMapUrl,
  type LatLng,
} from '../lib/utils';

interface MapViewProps {
  focusedDoctor?: Doctor | null;
  onClearFocused?: () => void;
  onStartVisit: (doctor: Doctor) => void;
}

interface DoctorPin {
  doctor: Doctor;
  pos: LatLng;
  exact: boolean;
  approx: boolean;
}

interface RouteSummary {
  distanceText: string;
  durationText: string;
  label: string;
  isRoadRoute: boolean;
}

interface PlaceSearchItem {
  id: string;
  name: string;
  address: string;
  pos: LatLng;
}

const DEFAULT_CENTER: LatLng = { lat: 31.0439, lng: 46.2573 }; // Nasiriyah, Iraq

const OSM_TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const OSM_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';
const SAT_TILE_URL =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const SAT_ATTR = '&copy; Esri World Imagery';

function buildPinIcon(active: boolean, exact: boolean, approx: boolean): L.DivIcon {
  const bg = active
    ? 'linear-gradient(135deg,#0f766e,#063330)'
    : approx
      ? '#b45309'
      : exact
        ? '#0f766e'
        : '#0369a1';
  const ring = active ? '2px solid #d6b267' : '2px solid #ffffff';
  const size = active ? 34 : 28;
  const shadow = active
    ? '0 6px 16px rgba(6,51,48,0.45)'
    : '0 3px 10px rgba(15,23,42,0.32)';

  return L.divIcon({
    className: 'medrep-leaflet-pin',
    iconSize: [size, size + 6],
    iconAnchor: [size / 2, size + 5],
    popupAnchor: [0, -(size + 2)],
    html: `<div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
      <div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:${ring};box-shadow:${shadow};display:flex;align-items:center;justify-content:center;color:#ffffff;font-size:${active ? 15 : 13}px;font-weight:700;">
        <svg width="${active ? 16 : 14}" height="${active ? 16 : 14}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 2v2"/><path d="M5 2v2"/><path d="M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1"/><path d="M8 15a6 6 0 0 0 12 0v-3"/><circle cx="20" cy="10" r="2"/></svg>
      </div>
      <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid ${active ? '#063330' : approx ? '#b45309' : exact ? '#0f766e' : '#0369a1'};margin-top:-1px;"></div>
    </div>`,
  });
}

function buildUserIcon(): L.DivIcon {
  return L.divIcon({
    className: 'medrep-user-pin',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<div style="width:18px;height:18px;border-radius:9999px;background:rgba(2,132,199,0.22);display:flex;align-items:center;justify-content:center;">
      <div style="width:11px;height:11px;border-radius:9999px;background:#0284c7;border:2px solid #ffffff;box-shadow:0 2px 6px rgba(2,132,199,0.5);"></div>
    </div>`,
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const MapView: React.FC<MapViewProps> = ({
  focusedDoctor,
  onClearFocused,
  onStartVisit,
}) => {
  const { data, isOnline, upsertDoctor, showToast } = useWorkspace();
  const isEn = data.settings.lang === 'en';
  const today = getLocalToday();

  const [periodFilter, setPeriodFilter] = useState<'all' | PlanPeriod>('daily');
  const [zoneFilter, setZoneFilter] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showUnpinned, setShowUnpinned] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const [viewMode, setViewMode] = useState<'classic' | 'interactive'>('classic');
  const [classicZoom, setClassicZoom] = useState(17);
  const [mapLayer, setMapLayer] = useState<'street' | 'satellite'>('street');
  const [manualCoords, setManualCoords] = useState('');
  const [resolving, setResolving] = useState(false);
  const [userPos, setUserPos] = useState<LatLng | null>(null);
  const [locatingUser, setLocatingUser] = useState(false);
  const [pinLoading, setPinLoading] = useState(false);
  const [pinMode, setPinMode] = useState(false);

  // Free place search via OpenStreetMap Nominatim (submit-only, zero fees)
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeSearching, setPlaceSearching] = useState(false);
  const [placeResults, setPlaceResults] = useState<PlaceSearchItem[]>([]);
  const [showPlaceResults, setShowPlaceResults] = useState(false);

  // Route drawing state (free OSRM road route with graceful straight-order fallback)
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeSummary, setRouteSummary] = useState<RouteSummary | null>(null);

  const [gpsGatePending, setGpsGatePending] = useState<{
    docId: string;
    coords: string;
    accuracy: number;
  } | null>(null);

  const mapPanelRef = useRef<HTMLDivElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const pinModeRef = useRef(false);
  const selectedDocRef = useRef<Doctor | null>(null);
  const onStartVisitRef = useRef(onStartVisit);
  const routeDrawRef = useRef<(doc: Doctor, target: LatLng) => void>(() => {});
  const lastFitSigRef = useRef('');

  useEffect(() => {
    pinModeRef.current = pinMode;
  }, [pinMode]);

  useEffect(() => {
    onStartVisitRef.current = onStartVisit;
  }, [onStartVisit]);

  const hiddenSpecs = useMemo(
    () => new Set(data.settings.hiddenSpecialties || []),
    [data.settings.hiddenSpecialties]
  );

  const periodDoctorIds = useMemo(() => {
    if (periodFilter === 'all') return null;
    const ids = new Set<string>();
    const names = new Set<string>();
    data.planEntries.forEach((p) => {
      if (p.period !== periodFilter) return;
      if (periodFilter === 'daily' && p.date !== today) return;
      if (p.doctorId) ids.add(p.doctorId);
      names.add(p.doctor);
    });
    return { ids, names };
  }, [data.planEntries, periodFilter, today]);

  const zones = useMemo(() => {
    const s = new Set<string>();
    data.doctors.forEach((d) => {
      const z = (d.mainStreet || d.district || '').trim();
      if (z) s.add(z);
    });
    return Array.from(s).slice(0, 14);
  }, [data.doctors]);

  const { matched, withoutExactCount, distanceMap, doctorPins } = useMemo(() => {
    let without = 0;
    const list: Doctor[] = [];
    const pins: DoctorPin[] = [];
    const dMap = new Map<string, number>();

    data.doctors.forEach((d) => {
      if (hiddenSpecs.has((d.specialty || 'غير محدد').trim())) return;
      if (
        periodDoctorIds &&
        !periodDoctorIds.ids.has(d.id) &&
        !periodDoctorIds.names.has(d.name)
      ) {
        return;
      }
      if (zoneFilter && (d.mainStreet || d.district || '').trim() !== zoneFilter) return;
      if (classFilter && (d.cls || '') !== classFilter) return;
      if (
        search.trim() &&
        !matchesSmartSearch(
          [d.name, d.pharmacy, d.region, d.mainStreet, d.district, d.specialty],
          search
        )
      ) {
        return;
      }

      const isApprox = isDoctorApproxPin(d);
      const exactFromFields = isApprox
        ? null
        : parseLatLng(d.coords) || parseLatLng(d.mapLink);
      const docPos = exactFromFields;
      if (!docPos) without += 1;

      if (!showUnpinned && !docPos) return;

      if (docPos) {
        if (userPos) dMap.set(d.id, haversineKm(userPos, docPos));
        pins.push({
          doctor: d,
          pos: docPos,
          exact: true,
          approx: false,
        });
      }
      list.push(d);
    });

    if (userPos) {
      list.sort((a, b) => (dMap.get(a.id) ?? 999999) - (dMap.get(b.id) ?? 999999));
    }

    return { matched: list, withoutExactCount: without, distanceMap: dMap, doctorPins: pins };
  }, [
    data.doctors,
    hiddenSpecs,
    periodDoctorIds,
    zoneFilter,
    classFilter,
    search,
    userPos,
    showUnpinned,
  ]);

  useEffect(() => {
    if (focusedDoctor) {
      setPeriodFilter('all');
      setShowUnpinned(true);
      setSelectedId(focusedDoctor.id);
      onClearFocused?.();
      return;
    }
    if (selectedId && !data.doctors.some((d) => d.id === selectedId)) {
      setSelectedId('');
    }
  }, [focusedDoctor, onClearFocused, selectedId, data.doctors]);

  const selectedDoctor = useMemo(() => {
    if (selectedId) return data.doctors.find((d) => d.id === selectedId) || null;
    return matched[0] || null;
  }, [selectedId, data.doctors, matched]);

  useEffect(() => {
    selectedDocRef.current = selectedDoctor;
  }, [selectedDoctor]);

  const selectedPin = useMemo(
    () => (selectedDoctor ? doctorPins.find((p) => p.doctor.id === selectedDoctor.id) || null : null),
    [selectedDoctor, doctorPins]
  );

  const selectedCoords =
    selectedDoctor && !isDoctorApproxPin(selectedDoctor)
      ? extractExactCoords(selectedDoctor.coords) || extractExactCoords(selectedDoctor.mapLink)
      : null;

  const classicEmbedUrl = useMemo(() => {
    if (!selectedCoords) return null;
    const t = mapLayer === 'satellite' ? 'k' : 'm';
    const hl = isEn ? 'en' : 'ar';
    return `https://maps.google.com/maps?q=${encodeURIComponent(selectedCoords)}&ll=${encodeURIComponent(selectedCoords)}&hl=${hl}&z=${classicZoom}&t=${t}&iwloc=A&output=embed`;
  }, [selectedCoords, mapLayer, classicZoom, isEn]);

  useEffect(() => {
    setManualCoords(selectedCoords || '');
  }, [selectedCoords, selectedDoctor?.id]);

  const routeUrl = useMemo(() => {
    const pts = matched
      .filter((d) => !isDoctorApproxPin(d))
      .map((d) => extractExactCoords(d.coords) || extractExactCoords(d.mapLink))
      .filter((c): c is string => Boolean(c));
    if (pts.length < 2) return null;
    const limited = pts.slice(0, 10);
    return `https://www.google.com/maps/dir/${limited.map((p) => encodeURIComponent(p)).join('/')}`;
  }, [matched]);

  const savePinCoords = useCallback(
    (doc: Doctor, pos: LatLng, label?: string) => {
      const coords = `${pos.lat.toFixed(6)},${pos.lng.toFixed(6)}`;
      const { coordsAccuracyM: _oldAcc, ...baseDoc } = doc;
      void _oldAcc;
      upsertDoctor({
        ...baseDoc,
        coords,
        mapLink: doc.mapLink || `https://www.google.com/maps?q=${coords}`,
        coordsPrecision: 'exact',
        coordsSource: 'manual',
      });
      setGpsGatePending(null);
      showToast(
        label
          ? isEn
            ? `Exact pin saved for ${doc.name} (${label}).`
            : `تم تثبيت موقع دقيق لـ ${doc.name}: ${label}`
          : isEn
            ? `Exact pin saved for ${doc.name}.`
            : `تم تثبيت الدبوس الدقيق للطبيب ${doc.name}: ${coords}`
      );
    },
    [upsertDoctor, isEn, showToast]
  );

  const ensureUserLocation = useCallback(
    (onSuccess: (pos: LatLng) => void) => {
      if (userPos) {
        onSuccess(userPos);
        return;
      }
      if (!navigator.geolocation) {
        showToast(isEn ? 'GPS unavailable.' : 'خدمة GPS غير متوفرة في هذا الجهاز.');
        return;
      }
      setLocatingUser(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setUserPos(next);
          setLocatingUser(false);
          onSuccess(next);
        },
        () => {
          setLocatingUser(false);
          showToast(
            isEn ? 'Allow location access for routing.' : 'تعذر تحديد موقعك — تأكد من إذن GPS.'
          );
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    },
    [userPos, isEn, showToast]
  );

  const clearRoute = useCallback(() => {
    routeLayerRef.current?.clearLayers();
    setRouteSummary(null);
  }, []);

  /** Draw free road route via public OSRM server, with graceful straight-order fallback if busy/offline */
  const drawFreeRoute = useCallback(
    async (stops: LatLng[], label: string) => {
      const map = mapInstanceRef.current;
      const layer = routeLayerRef.current;
      if (!map || !layer || stops.length < 2) return;

      layer.clearLayers();
      setRouteLoading(true);
      setRouteSummary(null);

      let drewRoad = false;
      if (isOnline) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        try {
          const coordStr = stops.map((s) => `${s.lng.toFixed(6)},${s.lat.toFixed(6)}`).join(';');
          const res = await fetch(
            `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
            { signal: controller.signal }
          );
          if (res.ok) {
            const json = (await res.json()) as {
              routes?: Array<{
                distance?: number;
                duration?: number;
                geometry?: { coordinates?: [number, number][] };
              }>;
            };
            const primary = json?.routes?.[0];
            const coords = primary?.geometry?.coordinates;
            if (primary && Array.isArray(coords) && coords.length > 1) {
              const latLngs = coords.map(([lng, lat]) => [lat, lng] as [number, number]);
              L.polyline(latLngs, {
                color: '#063330',
                weight: 7,
                opacity: 0.28,
              }).addTo(layer);
              L.polyline(latLngs, {
                color: '#0f766e',
                weight: 4.5,
                opacity: 0.94,
              }).addTo(layer);
              map.fitBounds(L.latLngBounds(latLngs), { padding: [48, 48] });

              const distKm = (primary.distance || 0) / 1000;
              const mins = Math.max(1, Math.round((primary.duration || 0) / 60));
              const durationText =
                mins < 60
                  ? isEn
                    ? `${mins} min`
                    : `${mins} د`
                  : isEn
                    ? `${Math.floor(mins / 60)}h ${mins % 60}m`
                    : `${Math.floor(mins / 60)} س ${mins % 60} د`;
              setRouteSummary({
                distanceText: formatDistanceKm(distKm, isEn),
                durationText,
                label,
                isRoadRoute: true,
              });
              drewRoad = true;
            }
          }
        } catch {
          // Gracefully fall back to direct ordered route line
        } finally {
          clearTimeout(timer);
        }
      }

      if (!drewRoad) {
        const latLngs = stops.map((s) => [s.lat, s.lng] as [number, number]);
        L.polyline(latLngs, {
          color: '#c29b4d',
          weight: 4,
          dashArray: '8 8',
          opacity: 0.95,
        }).addTo(layer);
        map.fitBounds(L.latLngBounds(latLngs), { padding: [48, 48] });

        let totalKm = 0;
        for (let i = 1; i < stops.length; i++) {
          totalKm += haversineKm(stops[i - 1], stops[i]);
        }
        setRouteSummary({
          distanceText: formatDistanceKm(totalKm, isEn),
          durationText: isEn ? 'Direct line' : 'خط مباشر',
          label,
          isRoadRoute: false,
        });
      }

      setRouteLoading(false);
    },
    [isOnline, isEn]
  );

  const handleDrawSingleRoute = useCallback(
    (doc: Doctor, targetPos: LatLng) => {
      setViewMode('interactive');
      ensureUserLocation((origin) => {
        setTimeout(() => {
          void drawFreeRoute([origin, targetPos], doc.name);
        }, 120);
      });
    },
    [ensureUserLocation, drawFreeRoute]
  );

  useEffect(() => {
    routeDrawRef.current = handleDrawSingleRoute;
  }, [handleDrawSingleRoute]);

  const handleDrawPlanRoute = () => {
    const pool = doctorPins.slice(0, 10);
    if (pool.length === 0) {
      showToast(
        isEn
          ? 'Pin at least one exact location first.'
          : 'ثبّت موقعاً دقيقاً واحداً على الأقل لرسم المسار.'
      );
      return;
    }
    setViewMode('interactive');
    if (userPos) {
      setTimeout(() => {
        void drawFreeRoute(
          [userPos, ...pool.map((p) => p.pos)],
          isEn ? `Tour (${pool.length} stops)` : `جولة اليوم (${pool.length} محطة)`
        );
      }, 150);
      return;
    }
    if (pool.length >= 2) {
      setTimeout(() => {
        void drawFreeRoute(
          pool.map((p) => p.pos),
          isEn ? `Tour (${pool.length} stops)` : `جولة (${pool.length} محطة)`
        );
      }, 150);
      return;
    }
    ensureUserLocation((origin) => {
      setTimeout(() => {
        void drawFreeRoute([origin, pool[0].pos], pool[0].doctor.name);
      }, 150);
    });
  };

  // Initialize Leaflet map when online and interactive mode is active
  useEffect(() => {
    if (!isOnline || viewMode !== 'interactive' || !mapElRef.current || mapInstanceRef.current) {
      return;
    }

    lastFitSigRef.current = '';
    const map = L.map(mapElRef.current, {
      center: [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng],
      zoom: 13,
      zoomControl: true,
    });

    const tile = L.tileLayer(mapLayer === 'satellite' ? SAT_TILE_URL : OSM_TILE_URL, {
      attribution: mapLayer === 'satellite' ? SAT_ATTR : OSM_ATTR,
      maxZoom: 19,
    }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const routeLayer = L.layerGroup().addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      if (!pinModeRef.current || !selectedDocRef.current) return;
      savePinCoords(selectedDocRef.current, { lat: ev.latlng.lat, lng: ev.latlng.lng });
      setPinMode(false);
    });

    mapInstanceRef.current = map;
    tileLayerRef.current = tile;
    markersLayerRef.current = markersLayer;
    routeLayerRef.current = routeLayer;

    // Ensure proper tile sizing after layout settles
    setTimeout(() => map.invalidateSize(), 150);

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      routeLayerRef.current = null;
      userMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, viewMode]);

  // Swap street / satellite tiles cleanly
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    tileLayerRef.current = L.tileLayer(mapLayer === 'satellite' ? SAT_TILE_URL : OSM_TILE_URL, {
      attribution: mapLayer === 'satellite' ? SAT_ATTR : OSM_ATTR,
      maxZoom: 19,
    }).addTo(map);
  }, [mapLayer]);

  // Sync user GPS marker
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (userMarkerRef.current) {
      map.removeLayer(userMarkerRef.current);
      userMarkerRef.current = null;
    }
    if (userPos) {
      userMarkerRef.current = L.marker([userPos.lat, userPos.lng], {
        icon: buildUserIcon(),
        zIndexOffset: 500,
      })
        .bindTooltip(isEn ? 'Your location' : 'موقعك الحالي')
        .addTo(map);
    }
  }, [userPos, isEn]);

  // Render all filtered doctor pins with rich interactive popups
  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();

    doctorPins.forEach((pin) => {
      const active = selectedDoctor?.id === pin.doctor.id;
      const marker = L.marker([pin.pos.lat, pin.pos.lng], {
        icon: buildPinIcon(active, pin.exact, pin.approx),
        zIndexOffset: active ? 400 : pin.exact ? 200 : 100,
      });

      const statusLabel = pin.approx
        ? isEn
          ? 'Old approx pin — re-pin exact'
          : 'دبوس قديم تقريبي — أعد التثبيت الدقيق'
        : pin.exact
          ? isEn
            ? 'Exact Door ✓'
            : 'موقع دقيق ✓'
          : isEn
            ? 'Coords'
            : 'إحداثيات';

      const statusColor = pin.approx ? '#b45309' : pin.exact ? '#047857' : '#0369a1';
      const dist = distanceMap.get(pin.doctor.id);
      const distStr = typeof dist === 'number' ? ` · ${formatDistanceKm(dist, isEn)}` : '';
      const sub = [pin.doctor.specialty, pin.doctor.pharmacy].filter(Boolean).join(' · ') || '—';
      const mapsUrl = getDoctorMapsUrl(pin.doctor, data.settings.defaultDistrict);

      const container = document.createElement('div');
      container.setAttribute('dir', isEn ? 'ltr' : 'rtl');
      container.style.cssText = 'min-width:205px;font-family:inherit;line-height:1.45;';
      container.innerHTML = `
        <div style="font-weight:700;font-size:13px;color:#063330;">${escapeHtml(pin.doctor.name)}</div>
        <div style="font-size:11px;color:#475569;margin-top:2px;">${escapeHtml(sub)}</div>
        <div style="font-size:11px;margin-top:4px;font-weight:600;color:${statusColor};">${escapeHtml(statusLabel)}${escapeHtml(distStr)}</div>
        <div style="display:flex;gap:5px;margin-top:8px;padding-top:7px;border-top:1px solid #e2e8f0;">
          <button data-act="visit" style="flex:1;padding:5px 8px;border-radius:7px;background:#0f766e;color:#fff;font-size:11px;font-weight:600;border:none;cursor:pointer;">${isEn ? 'Visit' : 'زيارة'}</button>
          <button data-act="route" style="padding:5px 8px;border-radius:7px;background:#f1f5f9;color:#0f172a;font-size:11px;font-weight:600;border:1px solid #cbd5e1;cursor:pointer;">${isEn ? 'Route' : 'مسار'}</button>
          <a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" style="padding:5px 8px;border-radius:7px;border:1px solid #cbd5e1;color:#334155;font-size:11px;font-weight:600;text-decoration:none;">Maps</a>
        </div>
      `;

      container.querySelector('[data-act="visit"]')?.addEventListener('click', () => {
        onStartVisitRef.current(pin.doctor);
      });
      container.querySelector('[data-act="route"]')?.addEventListener('click', () => {
        routeDrawRef.current(pin.doctor, pin.pos);
      });

      marker.on('click', () => {
        setSelectedId(pin.doctor.id);
        setGpsGatePending(null);
      });

      marker.bindPopup(container, { maxWidth: 260 });
      marker.addTo(layer);
    });

    const sig = `${periodFilter}|${zoneFilter}|${classFilter}|${doctorPins.length}`;
    if (sig !== lastFitSigRef.current) {
      lastFitSigRef.current = sig;
      if (doctorPins.length === 1 && !userPos) {
        map.setView([doctorPins[0].pos.lat, doctorPins[0].pos.lng], 16);
      } else if (doctorPins.length > 0) {
        const bounds = L.latLngBounds(doctorPins.map((p) => [p.pos.lat, p.pos.lng] as [number, number]));
        if (userPos) bounds.extend([userPos.lat, userPos.lng]);
        map.fitBounds(bounds, { padding: [46, 46] });
      }
    }
  }, [
    viewMode,
    doctorPins,
    selectedDoctor,
    distanceMap,
    periodFilter,
    zoneFilter,
    classFilter,
    userPos,
    isEn,
    data.settings.defaultDistrict,
  ]);

  const fitAllPins = () => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (doctorPins.length === 0) {
      map.setView(userPos ? [userPos.lat, userPos.lng] : [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng], 13);
      return;
    }
    const bounds = L.latLngBounds(doctorPins.map((p) => [p.pos.lat, p.pos.lng] as [number, number]));
    if (userPos) bounds.extend([userPos.lat, userPos.lng]);
    map.fitBounds(bounds, { padding: [46, 46] });
  };

  const panToDoctor = (doc: Doctor) => {
    if (isDoctorApproxPin(doc)) return;
    const map = mapInstanceRef.current;
    const pos = parseLatLng(doc.coords) || parseLatLng(doc.mapLink);
    if (map && pos) {
      map.setView([pos.lat, pos.lng], Math.max(map.getZoom(), 16), { animate: true });
    }
  };

  // Free place search via OpenStreetMap Nominatim (triggered ONLY on form submit)
  const handlePlaceSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = placeQuery.trim();
    if (!q || !isOnline) return;
    setPlaceSearching(true);
    setShowPlaceResults(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=iq&accept-language=ar,en&q=${encodeURIComponent(q)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('search_failed');
      const arr = (await res.json()) as Array<{
        place_id?: number;
        display_name?: string;
        name?: string;
        lat?: string;
        lon?: string;
      }>;
      const items: PlaceSearchItem[] = [];
      arr.forEach((r, idx) => {
        const lat = Number(r.lat);
        const lng = Number(r.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        items.push({
          id: String(r.place_id || idx),
          name: r.name || (r.display_name || q).split(',')[0],
          address: r.display_name || '',
          pos: { lat, lng },
        });
      });
      setPlaceResults(items);
      if (items.length === 0) {
        showToast(isEn ? 'No matching places found.' : 'لا توجد نتائج — يمكنك النقر مباشرة على الخريطة.');
      } else if (mapInstanceRef.current) {
        mapInstanceRef.current.setView([items[0].pos.lat, items[0].pos.lng], 16, { animate: true });
      }
    } catch {
      setPlaceResults([]);
      showToast(isEn ? 'Place search unavailable.' : 'تعذر البحث الآن — انقر موقع العيادة على الخريطة.');
    } finally {
      setPlaceSearching(false);
    }
  };

  // STRICTLY EXACT link resolution — NEVER saves approximate coordinates!
  const handleResolveExact = async (doc: Doctor) => {
    const raw = (doc.mapLink || '').trim();
    if (!raw) return;
    const isShort = isShortMapsUrl(raw);
    setResolving(true);
    const res = await resolveShortMapUrl(raw);
    setResolving(false);

    if (res.coords && res.precision !== 'approx' && res.source !== 'geocode') {
      const nextMapLink =
        isShort || !doc.mapLink ? res.resolvedUrl || normalizeMapInput(raw) : doc.mapLink;
      const { coordsAccuracyM: _oldAcc, ...baseDoc } = doc;
      void _oldAcc;
      upsertDoctor({
        ...baseDoc,
        coords: res.coords,
        mapLink: nextMapLink,
        coordsPrecision: 'exact',
        coordsSource: 'google_pin',
      });
      setGpsGatePending(null);
      const parsed = parseLatLng(res.coords);
      if (parsed && mapInstanceRef.current) {
        mapInstanceRef.current.setView([parsed.lat, parsed.lng], 17, { animate: true });
      }
      showToast(
        isEn
          ? `Exact coordinates extracted: ${res.coords}`
          : `تم استخراج الموقع الدقيق مباشرة من الرابط: ${res.coords}`
      );
      return;
    }

    if (isShort && res.resolvedUrl && res.resolvedUrl !== doc.mapLink) {
      upsertDoctor({ ...doc, mapLink: res.resolvedUrl });
    }
    showToast(
      res.error ||
        (isEn
          ? 'No exact coordinates inside this link — no approximate pin was saved. Pin on the map or lock GPS at the door.'
          : 'لا يحتوي هذا الرابط على إحداثيات دقيقة — لم يُحفظ موقع تقريبي. ثبّت الدبوس بالنقر على الخريطة أو عبر GPS عند الباب.')
    );
  };

  const handleSaveManualCoords = (doc: Doctor) => {
    const extracted = extractExactCoords(manualCoords);
    if (!extracted) {
      showToast(
        isEn
          ? 'Enter exact coordinates (31.043900, 46.257300), DMS, Plus Code, or a full Maps link.'
          : 'أدخل إحداثيات دقيقة (31.043900, 46.257300)، أو DMS، أو Plus Code، أو رابطاً كاملاً.'
      );
      return;
    }
    const { coordsAccuracyM: _oldAcc, ...baseDoc } = doc;
    void _oldAcc;
    upsertDoctor({
      ...baseDoc,
      coords: extracted,
      mapLink: doc.mapLink || `https://www.google.com/maps?q=${extracted}`,
      coordsPrecision: 'exact',
      coordsSource: 'manual',
    });
    setGpsGatePending(null);
    const parsed = parseLatLng(extracted);
    if (parsed && mapInstanceRef.current) {
      mapInstanceRef.current.setView([parsed.lat, parsed.lng], 17, { animate: true });
    }
    showToast(isEn ? 'Exact coordinates saved.' : 'تم حفظ الإحداثيات الدقيقة.');
  };

  const commitGpsPin = (doc: Doctor, coords: string, accuracy: number) => {
    const accRounded = Math.round(accuracy);
    upsertDoctor({
      ...doc,
      coords,
      mapLink: doc.mapLink || `https://www.google.com/maps?q=${coords}`,
      coordsPrecision: 'exact',
      coordsSource: 'gps',
      coordsAccuracyM: accRounded,
    });
    setGpsGatePending(null);
    const parsed = parseLatLng(coords);
    if (parsed && mapInstanceRef.current) {
      mapInstanceRef.current.setView([parsed.lat, parsed.lng], 17, { animate: true });
    }
    showToast(
      isEn
        ? `Exact door pin saved (±${accRounded}m).`
        : `تم تثبيت دبوس الباب الدقيق (${formatGpsAccuracy(accRounded, false)}).`
    );
  };

  const handlePinMyGps = (doc: Doctor) => {
    if (!navigator.geolocation) {
      showToast(isEn ? 'GPS unavailable on this device.' : 'خدمة GPS غير متوفرة في هذا الجهاز.');
      return;
    }
    setPinLoading(true);
    setGpsGatePending(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPinLoading(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserPos({ lat, lng });
        const coords = `${lat.toFixed(6)},${lng.toFixed(6)}`;
        const accuracy = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 999;
        if (accuracy > GPS_ACCURACY_GATE_M) {
          setGpsGatePending({ docId: doc.id, coords, accuracy });
          showToast(
            isEn
              ? `Weak GPS signal (${formatGpsAccuracy(accuracy, true)}) — retry closer to the door.`
              : `دقة GPS ضعيفة (${formatGpsAccuracy(accuracy, false)}) — لن يُحفظ كموقع تقريبي.`
          );
          return;
        }
        commitGpsPin(doc, coords, accuracy);
      },
      () => {
        setPinLoading(false);
        showToast(isEn ? 'Could not capture GPS.' : 'تعذر التقاط الموقع — تأكد من إذن GPS.');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleSortNearest = () => {
    if (userPos) {
      setUserPos(null);
      showToast(isEn ? 'Distance sort cleared.' : 'تم إلغاء الترتيب حسب المسافة.');
      return;
    }
    ensureUserLocation(() => {
      showToast(isEn ? 'Sorted nearest first.' : 'تم ترتيب الأطباء من الأقرب لموقعك.');
    });
  };

  return (
    <div className="space-y-4">
      {/* Control Header */}
      <section className="luxury-card overflow-hidden rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-4 space-y-3">
        <div className="h-[2px] -mx-4 -mt-4 mb-1 gold-rule opacity-75" aria-hidden="true" />
        <CardMolecularWatermark className="w-40 h-28 absolute -top-2 -left-4 text-teal-700/[0.06] dark:text-teal-300/[0.06]" />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEn ? 'Field Map & Exact Pins' : 'الخريطة الميدانية المجانية (تحديد دقيق فقط)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
              {doctorPins.length} {isEn ? 'exact pins' : 'موقع دقيق'}
              {withoutExactCount > 0 &&
                (isEn
                  ? ` · ${withoutExactCount} need exact coordinates`
                  : ` · ${withoutExactCount} بحاجة لإحداثيات دقيقة`)}
              {' · '}
              {isEn ? '100% Free — Classic Google View' : 'مجانية بالكامل — بالشكل الكلاسيكي لخرائط Google'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSortNearest}
              disabled={locatingUser}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                userPos
                  ? 'bg-sky-700 text-white border-sky-700'
                  : 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-200 hover:border-teal-600/50'
              }`}
            >
              <LocateFixed className="w-3.5 h-3.5" />
              <span>
                {locatingUser
                  ? isEn
                    ? 'Locating...'
                    : 'تحديد...'
                  : userPos
                    ? isEn
                      ? 'Nearest: ON'
                      : 'مرتب بالأقرب ✓'
                    : isEn
                      ? 'Sort nearest'
                      : 'الأقرب لي (GPS)'}
              </span>
            </button>

            {doctorPins.length >= 1 && isOnline && (
              <button
                type="button"
                onClick={handleDrawPlanRoute}
                disabled={routeLoading}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-gradient-to-l from-teal-700 to-teal-800 hover:brightness-105 text-white text-xs font-semibold shadow-xs disabled:opacity-60"
              >
                <Route className="w-3.5 h-3.5" />
                <span>{isEn ? 'Draw Route' : 'رسم المسار'}</span>
              </button>
            )}

            {routeUrl && (
              <a
                href={routeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-[#c29b4d]/50 bg-white/90 dark:bg-slate-900/80 text-teal-800 dark:text-teal-300 text-xs font-semibold hover:bg-teal-50 dark:hover:bg-teal-950/40"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>{isEn ? 'Google Tour' : 'جولة Google Maps'}</span>
              </a>
            )}
          </div>
        </div>

        {/* Period segmented filter */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['daily', isEn ? "Today's plan" : 'خطة اليوم'],
                ['weekly', isEn ? 'Weekly' : 'الأسبوعية'],
                ['monthly', isEn ? 'Monthly' : 'الشهرية'],
                ['all', isEn ? 'All doctors' : 'الكل'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPeriodFilter(id)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold transition-all ${
                  periodFilter === id
                    ? 'bg-teal-700 text-white shadow-xs ring-1 ring-[#d6b267]/50'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowUnpinned((v) => !v)}
            className={`min-h-[34px] px-3 rounded-lg text-[11px] font-semibold border transition-colors ${
              showUnpinned
                ? 'border-[#c29b4d] bg-[#c29b4d]/15 text-amber-900 dark:text-amber-200'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
            }`}
          >
            {showUnpinned
              ? isEn
                ? 'Showing unpinned too'
                : 'عرض غير المثبتين: مفعّل'
              : isEn
                ? 'Show unpinned to pin'
                : 'إظهار غير المثبتين للتثبيت'}
          </button>
        </div>

        {/* Search & filters */}
        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="relative sm:col-span-6">
            <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 right-3 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isEn ? 'Filter doctor list...' : 'تصفية قائمة الأطباء أو الشوارع...'}
              className="w-full min-h-[40px] pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm"
            />
          </div>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="sm:col-span-3 min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            <option value="">{isEn ? 'All zones' : 'كل المناطق'}</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="sm:col-span-3 min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
          >
            <option value="">{isEn ? 'All classes' : 'كل الأصناف'}</option>
            {data.classOptions
              .filter((c) => c.value)
              .map((c) => (
                <option key={c.value} value={c.value}>
                  {c.value}
                </option>
              ))}
          </select>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Doctor List */}
        <div className="luxury-card lg:col-span-4 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 p-3 space-y-2 max-h-[360px] lg:max-h-[680px] overflow-y-auto">
          {matched.length === 0 ? (
            <div className="py-10 px-3 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <MapPin className="w-7 h-7 mx-auto text-slate-400" />
              <p>
                {periodFilter !== 'all'
                  ? isEn
                    ? 'No mapped doctors in this plan period.'
                    : 'لا يوجد أطباء بموقع محفوظ ضمن هذه الخطة.'
                  : isEn
                    ? 'Enable "Show unpinned" to click the map and set exact pins.'
                    : 'فعّل خيار «إظهار غير المثبتين» أو أضف روابط دقيقة من قسم الأطباء.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {periodFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setPeriodFilter('all')}
                    className="min-h-[36px] px-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-200 font-semibold"
                  >
                    {isEn ? 'Show all doctors' : 'عرض كل الأطباء'}
                  </button>
                )}
                {!showUnpinned && (
                  <button
                    type="button"
                    onClick={() => setShowUnpinned(true)}
                    className="min-h-[36px] px-3 rounded-xl border border-[#c29b4d]/60 text-amber-800 dark:text-amber-200 font-semibold"
                  >
                    {isEn ? 'Show unpinned' : 'إظهار غير المثبتين'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            matched.map((d) => {
              const active = selectedDoctor?.id === d.id;
              const isExact = isDoctorExactPin(d);
              const isApprox = isDoctorApproxPin(d);
              const hasNumeric = !isApprox && Boolean(parseLatLng(d.coords) || parseLatLng(d.mapLink));
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(d.id);
                    setGpsGatePending(null);
                    panToDoctor(d);
                    if (window.innerWidth < 1024) {
                      mapPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }
                  }}
                  className={`w-full text-right p-3 rounded-xl border transition-all ${
                    active
                      ? 'bg-teal-50/90 dark:bg-teal-950/45 border-teal-600/70 ring-1 ring-[#c29b4d]/45'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                      {d.name}
                    </span>
                    <span
                      className={`text-[10px] font-semibold tabular-nums shrink-0 ${
                        distanceMap.has(d.id)
                          ? 'text-sky-700 dark:text-sky-300 font-mono'
                          : isExact
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isApprox
                              ? 'text-amber-600 dark:text-amber-400'
                              : hasNumeric
                                ? 'text-teal-700 dark:text-teal-400'
                                : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {distanceMap.has(d.id)
                        ? formatDistanceKm(distanceMap.get(d.id)!, isEn)
                        : isExact
                          ? isEn
                            ? 'Exact ✓'
                            : 'دقيق ✓'
                          : isApprox
                            ? isEn
                              ? 'Re-pin!'
                              : 'أعد التثبيت'
                            : hasNumeric
                              ? isEn
                                ? 'Coords'
                                : 'إحداثيات'
                              : d.mapLink
                                ? isEn
                                  ? 'Link only'
                                  : 'رابط فقط'
                                : isEn
                                  ? 'No pin'
                                  : 'بدون موقع'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {[d.pharmacy, d.mainStreet || d.district].filter(Boolean).join(' · ') || '—'}
                  </p>
                </button>
              );
            })
          )}
        </div>

        {/* Free Interactive Leaflet Map Panel */}
        <div
          ref={mapPanelRef}
          className="luxury-card lg:col-span-8 scroll-mt-16 rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-800/90 overflow-hidden flex flex-col"
        >
          {/* Selected Doctor Action Header */}
          {selectedDoctor && (
            <div className="p-3.5 sm:p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-l from-teal-50/40 to-transparent dark:from-teal-950/25">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
                    {selectedDoctor.name}
                  </h3>
                  {selectedCoords && (
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                      {isEn ? 'Exact ✓' : 'موقع دقيق ✓'}
                    </span>
                  )}
                  {!selectedCoords && isDoctorApproxPin(selectedDoctor) && (
                    <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                      {isEn ? 'Old approx hidden — set exact' : 'تقريبي قديم مخفي — ثبّت موقعاً دقيقاً'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {selectedDoctor.region ||
                    [selectedDoctor.pharmacy, selectedDoctor.district, selectedDoctor.mainStreet]
                      .filter(Boolean)
                      .join(' · ') ||
                    '—'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onStartVisit(selectedDoctor)}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  <Stethoscope className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Visit' : 'زيارة'}</span>
                </button>
                {selectedPin && isOnline && (
                  <button
                    type="button"
                    onClick={() => handleDrawSingleRoute(selectedDoctor, selectedPin.pos)}
                    disabled={routeLoading}
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold disabled:opacity-60"
                  >
                    <Route className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Route' : 'رسم المسار'}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={pinLoading}
                  onClick={() => handlePinMyGps(selectedDoctor)}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-teal-700/40 bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 text-xs font-semibold hover:bg-teal-50 dark:hover:bg-teal-950/40 disabled:opacity-60"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  <span>{pinLoading ? '...' : isEn ? 'Door GPS' : 'GPS عند الباب'}</span>
                </button>
                <a
                  href={getWhatsAppUrl(
                    buildDoctorWhatsAppText(selectedDoctor, data.settings.defaultDistrict),
                    data.settings.supervisorWa
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold"
                  title={isEn ? 'Share via WhatsApp' : 'مشاركة واتساب'}
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                </a>
                <a
                  href={getDoctorMapsUrl(selectedDoctor, data.settings.defaultDistrict)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  title={isEn ? 'Open in Google Maps' : 'فتح في Google Maps (مجاني)'}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}

          {/* GPS 40m Accuracy Gate — STRICT: never offers approximate save */}
          {selectedDoctor && gpsGatePending && gpsGatePending.docId === selectedDoctor.id && (
            <div className="px-4 py-3 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-300 dark:border-amber-800 space-y-2 text-xs">
              <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                <p className="leading-relaxed">
                  {isEn
                    ? `GPS accuracy is ${formatGpsAccuracy(gpsGatePending.accuracy, true)} (above the ${GPS_ACCURACY_GATE_M}m exact threshold). Move outside near the door and retry, or tap the exact building on the map.`
                    : `دقة GPS الحالية ${formatGpsAccuracy(gpsGatePending.accuracy, false)} وهي أكبر من حد الدقة (${GPS_ACCURACY_GATE_M}م). احتراماً للدقة لن يتم حفظ موقع تقريبي — اقترب من الباب وأعد المحاولة أو انقر المبنى على الخريطة.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={pinLoading}
                  onClick={() => handlePinMyGps(selectedDoctor)}
                  className="min-h-[34px] px-3 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-60"
                >
                  {isEn ? 'Retry GPS' : 'إعادة المحاولة'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGpsGatePending(null);
                    setViewMode('interactive');
                    setPinMode(true);
                  }}
                  className="min-h-[34px] px-3 rounded-lg border border-amber-500 text-amber-900 dark:text-amber-200 font-semibold"
                >
                  {isEn ? 'Tap building on map' : 'تثبيت المبنى بالنقر'}
                </button>
                <button
                  type="button"
                  onClick={() => setGpsGatePending(null)}
                  className="min-h-[34px] px-2.5 rounded-lg text-slate-600 dark:text-slate-300 font-medium"
                >
                  {isEn ? 'Cancel' : 'إلغاء'}
                </button>
              </div>
            </div>
          )}

          {/* Free Map Toolbar + Canvas (or Luxury Offline Art) */}
          {!isOnline ? (
            <div className="relative min-h-[390px] sm:min-h-[460px] flex flex-col items-center justify-center p-6 text-center overflow-hidden">
              <img
                src={luxuryMapArt}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-[#063330]/92 via-[#094a45]/78 to-[#063330]/65"
              />
              <div className="relative z-10 max-w-md space-y-3 text-white">
                <WifiOff className="w-9 h-9 mx-auto text-[#f0d89e]" />
                <h3 className="text-base font-bold">
                  {isEn
                    ? 'Offline mode — map tiles paused'
                    : 'أنت بدون إنترنت — عرض الخريطة متوقف مؤقتاً'}
                </h3>
                <p className="text-xs text-teal-100/90 leading-relaxed">
                  {isEn
                    ? 'GPS door locking and direct Google Maps links remain ready without internet.'
                    : 'تثبيت دبوس GPS عند باب العيادة وروابط Google Maps المحفوظة متوفرة حتى بدون نت.'}
                </p>
                {selectedCoords && (
                  <p dir="ltr" className="text-xs font-mono text-[#f0d89e]">
                    {selectedCoords}
                  </p>
                )}
                {selectedDoctor && (
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    <button
                      type="button"
                      disabled={pinLoading}
                      onClick={() => handlePinMyGps(selectedDoctor)}
                      className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-white text-teal-900 text-xs font-bold shadow-md disabled:opacity-60"
                    >
                      <LocateFixed className="w-4 h-4" />
                      <span>
                        {pinLoading
                          ? isEn
                            ? 'Locating...'
                            : 'جاري التحديد...'
                          : isEn
                            ? 'Lock Door GPS'
                            : 'تثبيت GPS عند الباب'}
                      </span>
                    </button>
                    <a
                      href={getDoctorMapsUrl(selectedDoctor, data.settings.defaultDistrict)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-teal-700 ring-1 ring-[#d6b267]/60 text-white text-xs font-semibold"
                    >
                      <ExternalLink className="w-4 h-4" />
                      <span>{isEn ? 'Open Maps app' : 'فتح تطبيق الخرائط'}</span>
                    </a>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <>
              {/* Mode Switcher + Free Controls Toolbar */}
              <div className="px-3 py-2.5 bg-slate-50/90 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-200/80 dark:bg-slate-900 border border-slate-300/70 dark:border-slate-700/80">
                  <button
                    type="button"
                    onClick={() => {
                      setPinMode(false);
                      setViewMode('classic');
                    }}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-all ${
                      viewMode === 'classic'
                        ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    <span>{isEn ? 'Google Classic (Free)' : 'خرائط Google (الشكل القديم)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('interactive')}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-all ${
                      viewMode === 'interactive'
                        ? 'bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{isEn ? 'All Pins / Pin Mode' : 'كل الدبابيس / تثبيت'}</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {viewMode === 'classic' && classicEmbedUrl && (
                    <div className="inline-flex items-center rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setClassicZoom((z) => Math.max(12, z - 1))}
                        className="min-w-[34px] min-h-[36px] flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={isEn ? 'Zoom out' : 'تصغير'}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-1.5 text-[11px] font-mono text-slate-500 tabular-nums">
                        {classicZoom}
                      </span>
                      <button
                        type="button"
                        onClick={() => setClassicZoom((z) => Math.min(20, z + 1))}
                        className="min-w-[34px] min-h-[36px] flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        title={isEn ? 'Zoom in' : 'تكبير'}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {viewMode === 'interactive' && (
                    <>
                      <button
                        type="button"
                        disabled={!selectedDoctor}
                        onClick={() => {
                          if (!selectedDoctor) return;
                          setPinMode((p) => {
                            const next = !p;
                            if (next) {
                              showToast(
                                isEn
                                  ? `Tap the exact clinic door for ${selectedDoctor.name}.`
                                  : `انقر الموقع الدقيق لعيادة ${selectedDoctor.name} على الخريطة.`
                              );
                            }
                            return next;
                          });
                        }}
                        className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl text-xs font-semibold border transition-colors disabled:opacity-50 ${
                          pinMode
                            ? 'bg-[#c29b4d] text-white border-[#a8843c]'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">
                          {pinMode
                            ? isEn
                              ? 'Tap map...'
                              : 'انقر الخريطة...'
                            : isEn
                              ? 'Click-to-pin'
                              : 'تثبيت بالنقر'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={fitAllPins}
                        className="inline-flex items-center justify-center min-w-[36px] min-h-[36px] rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                        title={isEn ? 'Fit all pins' : 'إظهار جميع الدبابيس'}
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setMapLayer((l) => (l === 'street' ? 'satellite' : 'street'))}
                    className="inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {mapLayer === 'street'
                        ? isEn
                          ? 'Satellite'
                          : 'فضائي'
                        : isEn
                          ? 'Street'
                          : 'خريطة'}
                    </span>
                  </button>
                </div>
              </div>

              {viewMode === 'interactive' && (
                <div className="px-3 py-2 bg-white/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
                  <div className="relative">
                    <form onSubmit={(e) => void handlePlaceSearch(e)} className="flex items-center gap-1.5">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute top-1/2 -translate-y-1/2 right-2.5 pointer-events-none" />
                        <input
                          type="search"
                          value={placeQuery}
                          onChange={(e) => setPlaceQuery(e.target.value)}
                          placeholder={
                            isEn
                              ? 'Search street to move map (verify exact door before pinning)...'
                              : 'ابحث عن شارع أو منطقة للانتقال إليها ثم انقر المبنى الدقيق...'
                          }
                          className="w-full min-h-[36px] pr-8 pl-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={placeSearching || !placeQuery.trim()}
                        className="min-h-[36px] px-3 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-55 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        {placeSearching ? '...' : isEn ? 'Find' : 'بحث'}
                      </button>
                    </form>

                    {showPlaceResults && placeResults.length > 0 && (
                      <div className="absolute top-full mt-1.5 inset-x-0 z-[1000] rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                        <div className="flex items-center justify-between px-3 py-1.5 bg-slate-50 dark:bg-slate-800/70 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          <span>
                            {selectedDoctor
                              ? isEn
                                ? 'Tap to move map (verify exact door before pinning)'
                                : 'انقر للانتقال إلى المكان ثم ثبّت الدبوس بدقة'
                              : isEn
                                ? 'Results'
                                : 'النتائج'}
                          </span>
                          <button
                            type="button"
                            onClick={() => setShowPlaceResults(false)}
                            className="p-0.5 hover:text-slate-800 dark:hover:text-slate-200"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {placeResults.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              mapInstanceRef.current?.setView([r.pos.lat, r.pos.lng], 17, {
                                animate: true,
                              });
                              setShowPlaceResults(false);
                              if (selectedDoctor) {
                                setPinMode(true);
                                showToast(
                                  isEn
                                    ? 'Now tap the exact clinic door on the map to save.'
                                    : 'الآن انقر نقطة العيادة الدقيقة على الخريطة لتثبيت الدبوس.'
                                );
                              }
                            }}
                            className="w-full text-right px-3 py-2.5 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors"
                          >
                            <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {r.name}
                            </div>
                            {r.address && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {r.address}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {viewMode === 'interactive' && pinMode && selectedDoctor && (
                <div className="px-4 py-2 bg-[#c29b4d]/15 border-b border-[#c29b4d]/40 text-xs text-slate-800 dark:text-amber-100 flex items-center justify-between gap-2">
                  <span>
                    {isEn
                      ? `Tap the exact clinic building for ${selectedDoctor.name}.`
                      : `وضع التثبيت الدقيق فعّال: انقر فوق مبنى عيادة ${selectedDoctor.name}.`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPinMode(false)}
                    className="font-bold text-teal-800 dark:text-teal-300 underline shrink-0"
                  >
                    {isEn ? 'Done' : 'إنهاء'}
                  </button>
                </div>
              )}

              {/* Map Viewport: Classic Free Google Maps Embed (exact coords ONLY) OR Interactive Free Map */}
              {viewMode === 'classic' ? (
                classicEmbedUrl ? (
                  <div className="relative w-full h-[430px] sm:h-[540px] bg-slate-100 dark:bg-slate-800">
                    <iframe
                      key={classicEmbedUrl}
                      src={classicEmbedUrl}
                      className="w-full h-full border-0 block"
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      allowFullScreen
                      title={
                        isEn
                          ? `Exact Google Map for ${selectedDoctor?.name || 'clinic'}`
                          : `خريطة Google الدقيقة للعيادة ${selectedDoctor?.name || ''}`
                      }
                    />
                  </div>
                ) : (
                  <div className="relative min-h-[410px] sm:min-h-[500px] flex flex-col items-center justify-center p-6 text-center overflow-hidden">
                    <img
                      src={luxuryMapArt}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#063330]/92 via-[#094a45]/78 to-[#063330]/65"
                    />
                    <div className="relative z-10 max-w-md space-y-3 text-white">
                      <MapPin className="w-9 h-9 mx-auto text-[#f0d89e]" />
                      <h3 className="text-base font-bold">
                        {selectedDoctor
                          ? isEn
                            ? `No exact pin yet for ${selectedDoctor.name}`
                            : `لا يوجد موقع دقيق محفوظ بعد لـ ${selectedDoctor.name}`
                          : isEn
                            ? 'Select a doctor with an exact pin'
                            : 'اختر طبيباً له موقع دقيق لعرض خريطته'}
                      </h3>
                      <p className="text-xs text-teal-100/90 leading-relaxed">
                        {isEn
                          ? 'Approximate locations are never displayed. Extract an exact link, lock GPS at the door, or tap the building on the interactive map.'
                          : 'لا نعرض أي موقع تقريبي إطلاقاً. استخرج الإحداثيات الدقيقة من الرابط، أو التقط GPS عند الباب، أو ثبّت المبنى بالنقر.'}
                      </p>
                      {selectedDoctor && (
                        <div className="flex flex-wrap justify-center gap-2 pt-2">
                          {selectedDoctor.mapLink &&
                            /^https?:\/\//i.test(normalizeMapInput(selectedDoctor.mapLink)) && (
                              <button
                                type="button"
                                disabled={resolving}
                                onClick={() => void handleResolveExact(selectedDoctor)}
                                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-white text-teal-900 text-xs font-bold shadow-md disabled:opacity-60"
                              >
                                <Sparkles className="w-4 h-4" />
                                <span>
                                  {resolving
                                    ? isEn
                                      ? 'Extracting...'
                                      : 'جاري الاستخراج...'
                                    : isEn
                                      ? 'Extract exact coords'
                                      : 'استخراج دقيق من الرابط'}
                                </span>
                              </button>
                            )}
                          <button
                            type="button"
                            disabled={pinLoading}
                            onClick={() => handlePinMyGps(selectedDoctor)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-teal-700 ring-1 ring-[#d6b267]/60 text-white text-xs font-semibold disabled:opacity-60"
                          >
                            <LocateFixed className="w-4 h-4" />
                            <span>{pinLoading ? '...' : isEn ? 'Door GPS' : 'GPS عند الباب'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setViewMode('interactive');
                              setPinMode(true);
                            }}
                            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-[#c29b4d] text-white text-xs font-semibold"
                          >
                            <Crosshair className="w-4 h-4" />
                            <span>{isEn ? 'Pin on map' : 'تثبيت بالنقر'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              ) : (
                <div className={`relative w-full h-[430px] sm:h-[540px] z-0 ${pinMode ? 'cursor-crosshair' : ''}`}>
                  <div ref={mapElRef} className="w-full h-full z-0" />

                  {(routeLoading || routeSummary) && (
                    <div className="absolute bottom-3 right-3 left-3 sm:left-auto sm:max-w-xs z-[600] rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-[#c29b4d]/45 shadow-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        {routeLoading ? (
                          <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">
                            {isEn ? 'Calculating route...' : 'جارٍ رسم المسار...'}
                          </p>
                        ) : routeSummary ? (
                          <>
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {routeSummary.label}
                            </p>
                            <p className="text-[11px] font-mono text-teal-700 dark:text-teal-300 tabular-nums">
                              {[routeSummary.distanceText, routeSummary.durationText]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={clearRoute}
                        className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <div className="hidden sm:flex items-center gap-2 absolute top-3 right-3 z-[500] px-3 py-1.5 rounded-xl bg-white/92 dark:bg-slate-900/92 backdrop-blur-sm border border-slate-200/80 dark:border-slate-700/80 shadow-xs text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-teal-700" />
                      {isEn ? 'Exact pins only' : 'مواقع دقيقة فقط'}
                    </span>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Bottom Exact Coordinate & Link Extraction Bar */}
          {selectedDoctor && (
            <div className="p-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-slate-500 dark:text-slate-400">
                    {isEn ? 'Saved coords:' : 'الإحداثيات الدقيقة:'}
                  </span>
                  <span dir="ltr" className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {selectedCoords || (isEn ? 'None yet' : 'غير محددة بعد')}
                  </span>
                  {selectedCoords && typeof selectedDoctor.coordsAccuracyM === 'number' && (
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      ({formatGpsAccuracy(selectedDoctor.coordsAccuracyM, isEn)})
                    </span>
                  )}
                  {isDoctorApproxPin(selectedDoctor) && (
                    <button
                      type="button"
                      onClick={() => {
                        const {
                          coordsPrecision: _p,
                          coordsSource: _s,
                          coordsAccuracyM: _a,
                          ...rest
                        } = selectedDoctor;
                        void _p;
                        void _s;
                        void _a;
                        upsertDoctor({ ...rest, coords: '' });
                        showToast(
                          isEn
                            ? 'Old approximate pin cleared.'
                            : 'تم مسح الإحداثي التقريبي القديم.'
                        );
                      }}
                      className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 underline shrink-0"
                    >
                      {isEn ? 'Clear old approx' : 'مسح التقريبي القديم'}
                    </button>
                  )}
                </div>
                {selectedDoctor.mapLink &&
                  /^https?:\/\//i.test(normalizeMapInput(selectedDoctor.mapLink)) && (
                    <button
                      type="button"
                      disabled={resolving}
                      onClick={() => void handleResolveExact(selectedDoctor)}
                      className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white font-semibold disabled:opacity-60"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {resolving
                          ? isEn
                            ? 'Extracting...'
                            : 'جاري الاستخراج...'
                          : isShortMapsUrl(selectedDoctor.mapLink)
                            ? isEn
                              ? 'Extract exact coords'
                              : 'فك الرابط الدقيق'
                            : isEn
                              ? 'Extract exact coords'
                              : 'استخراج دقيق من الرابط'}
                      </span>
                    </button>
                  )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={manualCoords}
                  onChange={(e) => setManualCoords(e.target.value)}
                  placeholder="31.043900, 46.257300"
                  className="flex-1 min-h-[38px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono text-left"
                />
                <button
                  type="button"
                  onClick={() => handleSaveManualCoords(selectedDoctor)}
                  className="min-h-[38px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
                >
                  {isEn ? 'Save exact coords' : 'حفظ الإحداثيات الدقيقة'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
