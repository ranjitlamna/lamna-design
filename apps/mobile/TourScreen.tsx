import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Button,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

interface TourStop {
  id: string;
  name: string;
  panoUrl?: string;
}

interface TourPayload {
  name: string;
  tour: { name: string; stops: TourStop[] };
}

export function TourScreen(props: {
  designApi: string;
  designId: string;
  tourId: string;
  token: string;
  onClose: () => void;
}) {
  const { designApi, designId, tourId, token, onClose } = props;
  const [data, setData] = useState<TourPayload | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const url = `${designApi.replace(/\/$/, '')}/share/designs/${encodeURIComponent(designId)}/tours/${encodeURIComponent(tourId)}?t=${encodeURIComponent(token)}`;
      const res = await fetch(url);
      const json = (await res.json()) as TourPayload & { error?: string };
      if (!res.ok) {
        setErr(JSON.stringify(json).slice(0, 400));
        return;
      }
      setData(json);
      setIdx(0);
    } catch (e) {
      setErr(String(e));
    }
  }, [designApi, designId, tourId, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const stop = data?.tour.stops[idx];

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Button title="Close" onPress={onClose} />
        <Text style={styles.title}>{data?.tour.name ?? 'Tour'}</Text>
      </View>
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {!data && !err ? <ActivityIndicator color="#f8fafc" /> : null}
      {stop ? (
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          <Text style={styles.stopTitle}>
            Stop {idx + 1}/{data!.tour.stops.length}: {stop.name}
          </Text>
          {stop.panoUrl ? (
            <Image source={{ uri: stop.panoUrl }} style={styles.pano} resizeMode="cover" />
          ) : (
            <Text style={styles.hint}>No panorama URL yet — render worker fills `panoUrl`.</Text>
          )}
          <View style={styles.nav}>
            <Button title="Prev" onPress={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} />
            <Button
              title="Next"
              onPress={() => setIdx((i) => Math.min((data?.tour.stops.length ?? 1) - 1, i + 1))}
              disabled={idx >= (data?.tour.stops.length ?? 1) - 1}
            />
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0f172a', padding: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  title: { color: '#f8fafc', fontSize: 16, fontWeight: '700', flex: 1 },
  stopTitle: { color: '#e2e8f0', fontSize: 14, marginBottom: 8 },
  pano: { width: '100%', height: 220, borderRadius: 8, backgroundColor: '#1e293b' },
  hint: { color: '#94a3b8', fontSize: 12, marginVertical: 8 },
  nav: { flexDirection: 'row', gap: 12, marginTop: 12 },
  err: { color: '#fca5a5', fontSize: 12, marginBottom: 8 },
});
