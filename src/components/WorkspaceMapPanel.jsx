import React, { useMemo } from 'react';
import { ExternalLink, MapPin, Navigation, Route } from 'lucide-react';

function isValidCoord(lat, lng) {
  const a = Number(lat);
  const b = Number(lng);
  return (
    lat !== null &&
    lat !== undefined &&
    lng !== null &&
    lng !== undefined &&
    Number.isFinite(a) &&
    Number.isFinite(b) &&
    a >= -90 &&
    a <= 90 &&
    b >= -180 &&
    b <= 180
  );
}

function buildOpenStreetMapUrl(lat, lng) {
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lng)}#map=15/${encodeURIComponent(lat)}/${encodeURIComponent(lng)}`;
}

export function WorkspaceMapPanel({
  mode = 'map',
  role = null,
  organizations = [],
  recommendations = [],
  volunteerProfile = null,
  deliveries = [],
  availableTasks = [],
  onEditOrganization,
}) {
  const markers = useMemo(() => {
    const items = [];

    for (const org of organizations) {
      if (isValidCoord(org.latitude, org.longitude)) {
        items.push({
          id: `org-${org.id}`,
          label: org.name,
          sublabel:
            org.organization_type === 'ngo'
              ? 'Your NGO Kitchen'
              : 'Your Restaurant Partner',
          kind: org.organization_type === 'ngo' ? 'ngo' : 'restaurant',
          lat: Number(org.latitude),
          lng: Number(org.longitude),
        });
      }
    }

    for (const rec of recommendations) {
      if (isValidCoord(rec.latitude, rec.longitude)) {
        items.push({
          id: `rec-${rec.organizationId}`,
          label: rec.organizationName,
          sublabel: rec.distance?.available
            ? `Match ${rec.score}/100 · ${rec.distance.km} km`
            : `Match ${rec.score}/100`,
          kind: 'ngo',
          lat: Number(rec.latitude),
          lng: Number(rec.longitude),
        });
      }
    }

    if (
      volunteerProfile &&
      isValidCoord(volunteerProfile.base_latitude, volunteerProfile.base_longitude)
    ) {
      items.push({
        id: 'vol-base',
        label: 'Your Courier Base',
        sublabel: volunteerProfile.transport_type || 'Volunteer',
        kind: 'volunteer',
        lat: Number(volunteerProfile.base_latitude),
        lng: Number(volunteerProfile.base_longitude),
      });
    }

    for (const del of deliveries) {
      if (
        isValidCoord(del.pickupRestaurant?.latitude, del.pickupRestaurant?.longitude)
      ) {
        items.push({
          id: `del-p-${del.id}`,
          label: del.pickupRestaurant.name,
          sublabel: `Pickup · ${del.donation?.food_name || 'Batch'}`,
          kind: 'restaurant',
          lat: Number(del.pickupRestaurant.latitude),
          lng: Number(del.pickupRestaurant.longitude),
        });
      }
      if (isValidCoord(del.dropoffNgo?.latitude, del.dropoffNgo?.longitude)) {
        items.push({
          id: `del-d-${del.id}`,
          label: del.dropoffNgo.name,
          sublabel: `Dropoff · ${del.status}`,
          kind: 'ngo',
          lat: Number(del.dropoffNgo.latitude),
          lng: Number(del.dropoffNgo.longitude),
        });
      }
    }

    for (const task of availableTasks) {
      if (isValidCoord(task.restaurant_latitude, task.restaurant_longitude)) {
        items.push({
          id: `task-p-${task.match_id}`,
          label: task.restaurant_name,
          sublabel: `Open Pickup · ${task.food_name}`,
          kind: 'restaurant',
          lat: Number(task.restaurant_latitude),
          lng: Number(task.restaurant_longitude),
        });
      }
      if (isValidCoord(task.ngo_latitude, task.ngo_longitude)) {
        items.push({
          id: `task-d-${task.match_id}`,
          label: task.ngo_name,
          sublabel:
            task.route_distance_km !== null && task.route_distance_km !== undefined
              ? `Open Dropoff · ${task.route_distance_km} km route`
              : 'Open Dropoff',
          kind: 'ngo',
          lat: Number(task.ngo_latitude),
          lng: Number(task.ngo_longitude),
        });
      }
    }

    const deduped = new Map();
    for (const item of items) {
      if (!deduped.has(item.id)) {
        deduped.set(item.id, item);
      }
    }
    return Array.from(deduped.values());
  }, [availableTasks, deliveries, organizations, recommendations, volunteerProfile]);

  const routeLines = useMemo(() => {
    const lines = [];
    for (const del of deliveries) {
      if (
        isValidCoord(del.pickupRestaurant?.latitude, del.pickupRestaurant?.longitude) &&
        isValidCoord(del.dropoffNgo?.latitude, del.dropoffNgo?.longitude)
      ) {
        lines.push({
          id: `route-${del.id}`,
          from: {
            lat: Number(del.pickupRestaurant.latitude),
            lng: Number(del.pickupRestaurant.longitude),
            name: del.pickupRestaurant.name,
          },
          to: {
            lat: Number(del.dropoffNgo.latitude),
            lng: Number(del.dropoffNgo.longitude),
            name: del.dropoffNgo.name,
          },
          status: del.status,
          foodName: del.donation?.food_name || 'Food Rescue Route',
        });
      }
    }
    for (const task of availableTasks) {
      if (
        isValidCoord(task.restaurant_latitude, task.restaurant_longitude) &&
        isValidCoord(task.ngo_latitude, task.ngo_longitude)
      ) {
        lines.push({
          id: `task-route-${task.match_id}`,
          from: {
            lat: Number(task.restaurant_latitude),
            lng: Number(task.restaurant_longitude),
            name: task.restaurant_name,
          },
          to: {
            lat: Number(task.ngo_latitude),
            lng: Number(task.ngo_longitude),
            name: task.ngo_name,
          },
          status: 'available_task',
          foodName: task.food_name,
        });
      }
    }
    return lines;
  }, [availableTasks, deliveries]);

  const projected = useMemo(() => {
    if (markers.length === 0) return { points: [], toSvg: () => ({ x: 320, y: 140 }) };
    const lats = markers.map((m) => m.lat);
    const lngs = markers.map((m) => m.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(maxLat - minLat, 0.02);
    const lngSpan = Math.max(maxLng - minLng, 0.02);

    const toSvg = (lat, lng) => {
      const x = 60 + ((lng - minLng) / lngSpan) * 520;
      const y = 230 - ((lat - minLat) / latSpan) * 180;
      return { x, y };
    };

    return {
      toSvg,
      points: markers.map((m) => ({
        ...m,
        ...toSvg(m.lat, m.lng),
      })),
    };
  }, [markers]);

  return (
    <div className="mt-4 space-y-4">
      <div className="rounded-2xl border border-[#e0ebd3] bg-[#edf5e3] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[#182c12]">
              {mode === 'routes' ? (
                <Route className="h-4 w-4 text-[#2d5d1a]" />
              ) : (
                <MapPin className="h-4 w-4 text-[#2d5d1a]" />
              )}
              <span>
                {mode === 'routes'
                  ? 'Live Rescue Routes & Coordinates'
                  : 'FoodLoop Partner Coordinate Map'}
              </span>
            </h2>
            <p className="mt-0.5 text-[11px] text-[#5c6c56]">
              Plotted directly from verified database coordinates (OpenStreetMap links included).
            </p>
          </div>
          {onEditOrganization && (role === 'restaurant' || role === 'ngo') && (
            <button
              type="button"
              onClick={onEditOrganization}
              className="rounded-lg border border-[#d6e4c7] bg-white px-3 py-1.5 text-[11.5px] font-semibold text-[#1b3214] hover:bg-[#f7faf2]"
            >
              Update Coordinates
            </button>
          )}
        </div>

        {markers.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[#c9dab6] bg-white p-6 text-center text-[12px] text-[#5c6c56]">
            No GPS coordinates recorded for your current{' '}
            {role === 'volunteer' ? 'deliveries or base location' : 'organizations or matches'} yet.
            Add latitude/longitude in your organization or volunteer profile to plot locations here.
          </div>
        ) : (
          <div className="mt-4 overflow-hidden rounded-xl border border-[#d6e4c7] bg-white">
            <svg
              viewBox="0 0 640 280"
              className="h-[240px] w-full bg-[#fafcf7]"
              role="img"
              aria-label="Coordinate plot of FoodLoop partners and delivery routes"
            >
              <defs>
                <pattern
                  id="mapGrid"
                  width="32"
                  height="32"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M 32 0 L 0 0 0 32"
                    fill="none"
                    stroke="#eef3e6"
                    strokeWidth="1"
                  />
                </pattern>
              </defs>
              <rect width="640" height="280" fill="url(#mapGrid)" />

              {routeLines.map((line) => {
                const start = projected.toSvg(line.from.lat, line.from.lng);
                const end = projected.toSvg(line.to.lat, line.to.lng);
                return (
                  <line
                    key={line.id}
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    stroke="#2d5d1a"
                    strokeWidth="2.5"
                    strokeDasharray="6 4"
                  />
                );
              })}

              {projected.points.map((pt) => {
                const fill =
                  pt.kind === 'ngo'
                    ? '#173611'
                    : pt.kind === 'volunteer'
                      ? '#1f5394'
                      : '#4c9028';
                return (
                  <g key={pt.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="8"
                      fill={fill}
                      stroke="#ccf44a"
                      strokeWidth="2.5"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 13}
                      textAnchor="middle"
                      fontSize="10.5"
                      fontWeight="600"
                      fill="#14270f"
                    >
                      {pt.label.slice(0, 22)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {markers.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {markers.map((marker) => (
            <div
              key={marker.id}
              className="flex items-start justify-between gap-2 rounded-xl border border-[#e3ecd7] bg-white p-3.5"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#182912] truncate">
                  <Navigation className="h-3.5 w-3.5 shrink-0 text-[#37751f]" />
                  <span className="truncate">{marker.label}</span>
                </p>
                <p className="mt-0.5 text-[11px] text-[#5c6c56]">
                  {marker.sublabel}
                </p>
                <p className="mt-1 text-[10.5px] text-[#7c8777]">
                  {marker.lat.toFixed(4)}, {marker.lng.toFixed(4)}
                </p>
              </div>
              <a
                href={buildOpenStreetMapUrl(marker.lat, marker.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#d6e4c7] bg-[#f4f8ee] px-2.5 py-1 text-[10.5px] font-semibold text-[#224d13] hover:bg-[#e5f6cb]"
              >
                <span>Map</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
