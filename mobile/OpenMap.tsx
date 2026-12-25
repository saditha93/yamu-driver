import { useEffect, useMemo, useRef, type ComponentType } from 'react';
import { TurboModuleRegistry, View, Text } from 'react-native';
import type { LatLng } from 'react-native-maps';
import leaflet from './leaflet.generated.json';

type WebViewProps = {
  ref?: unknown;
  originWhitelist?: string[];
  source: { html: string };
  style?: object;
  scrollEnabled?: boolean;
  onLoadEnd?: () => void;
};

let MapWebView: ComponentType<WebViewProps> | null = null;
try {
  if (TurboModuleRegistry.get('RNCWebViewModule')) {
    MapWebView = (require('react-native-webview') as { WebView: ComponentType<WebViewProps> }).WebView;
  }
} catch {
  MapWebView = null;
}

type SurgeZone = { id: string; pickup: string; latitude: number; longitude: number; radiusKm: number; surgePercent: number };

export function OpenMap({
  center, pickup, dropoff, driver, surgeZones = [], stops = [], route,
  follow = false, fit = false, height = 305,
}: {
  center: LatLng;
  pickup?: LatLng;
  dropoff?: LatLng;
  driver?: LatLng;
  surgeZones?: SurgeZone[];
  stops?: LatLng[];
  route?: LatLng[];
  follow?: boolean;
  fit?: boolean;
  height?: number;
}) {
  const webRef = useRef<{ injectJavaScript?: (js: string) => void } | null>(null);

  const html = useMemo(() => `<!doctype html>
<html>
<head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/>
<style>
${leaflet.css}
html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#E9F0EC;}
.yamu-pin{display:flex;align-items:center;justify-content:center;border-radius:999px;color:#fff;font-weight:800;font-family:sans-serif;font-size:12px;border:2px solid #fff;box-shadow:0 3px 8px rgba(15,61,62,.35);}
.yamu-drv{width:28px;height:28px;border-radius:999px;background:#0F3D3E;border:2.5px solid #E8A838;display:flex;align-items:center;justify-content:center;color:#E8A838;font-size:13px;font-weight:900;box-shadow:0 3px 8px rgba(0,0,0,.3);}
</style>
</head>
<body>
<div id="map"></div>
<script>${leaflet.js}</script>
<script>
const map = L.map('map', { zoomControl: false, attributionControl: false }).setView([${center.latitude}, ${center.longitude}], 14);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
const layer = L.layerGroup().addTo(map);
window.__yamuDriverUpdate = function(state) {
  layer.clearLayers();
  if (!state.pickup && state.surgeZones) {
    state.surgeZones.filter(z => z.surgePercent > 100).forEach(z => {
      const high = z.surgePercent >= 150;
      L.circle([z.latitude, z.longitude], {
        radius: Math.min(z.radiusKm, 12) * 500,
        color: high ? '#EF4444' : '#D97706',
        weight: 1.8,
        fillColor: high ? '#EF4444' : '#E8A838',
        fillOpacity: 0.22,
      }).addTo(layer);
    });
  }
  if (state.route && state.route.length > 1) {
    const latlngs = state.route.map(p => [p.latitude, p.longitude]);
    L.polyline(latlngs, { color: '#0F3D3E', weight: 6, opacity: 0.9 }).addTo(layer);
    L.polyline(latlngs, { color: '#E8A838', weight: 2.5, dashArray: '8 10', opacity: 0.95 }).addTo(layer);
  }
  if (state.pickup) {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-pin" style="width:26px;height:26px;background:#10B981;">A</div>', iconSize: [26,26], iconAnchor: [13,13] });
    L.marker([state.pickup.latitude, state.pickup.longitude], { icon }).addTo(layer);
  }
  (state.stops || []).forEach((s, i) => {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-pin" style="width:22px;height:22px;background:#E8A838;color:#0F3D3E;">'+(i+1)+'</div>', iconSize: [22,22], iconAnchor: [11,11] });
    L.marker([s.latitude, s.longitude], { icon }).addTo(layer);
  });
  if (state.dropoff) {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-pin" style="width:26px;height:26px;background:#E11D48;border-radius:7px;">B</div>', iconSize: [26,26], iconAnchor: [13,13] });
    L.marker([state.dropoff.latitude, state.dropoff.longitude], { icon }).addTo(layer);
  }
  if (state.driver) {
    const icon = L.divIcon({ className: '', html: '<div class="yamu-drv">★</div>', iconSize: [28,28], iconAnchor: [14,14] });
    L.marker([state.driver.latitude, state.driver.longitude], { icon }).addTo(layer);
    if (state.follow) map.panTo([state.driver.latitude, state.driver.longitude]);
  }
  if (state.fit && state.pickup && state.dropoff) {
    const pts = [state.pickup, ...(state.stops || []), state.dropoff].map(p => [p.latitude, p.longitude]);
    map.fitBounds(L.latLngBounds(pts), { padding: [32, 32] });
  }
};
</script>
</body>
</html>`, []);

  const payload = useMemo(() => JSON.stringify({
    pickup, dropoff, driver, surgeZones, stops, route, follow, fit,
  }), [pickup, dropoff, driver, surgeZones, stops, route, follow, fit]);

  useEffect(() => {
    webRef.current?.injectJavaScript?.(`window.__yamuDriverUpdate && window.__yamuDriverUpdate(${payload}); true;`);
  }, [payload]);

  if (!MapWebView) {
    return (
      <View style={{ height, borderRadius: 16, overflow: 'hidden', backgroundColor: '#F2ECE0', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <Text style={{ color: '#0F3D3E', fontSize: 13, fontFamily: 'PlusJakartaSans_700Bold' }}>Map preview ready in release APK</Text>
      </View>
    );
  }

  return (
    <View style={{ height, borderRadius: 16, overflow: 'hidden', position: 'relative' }}>
      <MapWebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html }}
        style={{ flex: 1 }}
        scrollEnabled={false}
        onLoadEnd={() => {
          webRef.current?.injectJavaScript?.(`window.__yamuDriverUpdate && window.__yamuDriverUpdate(${payload}); true;`);
        }}
      />
      <View pointerEvents="none" style={{ position: 'absolute', bottom: 28, left: 10, backgroundColor: 'rgba(15,61,62,0.88)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }}>
        <Text style={{ color: 'white', fontSize: 10, fontFamily: 'PlusJakartaSans_700Bold' }}>OpenMap · OSM</Text>
      </View>
    </View>
  );
}
