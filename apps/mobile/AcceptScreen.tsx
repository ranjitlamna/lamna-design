import { useRef, useState } from 'react';
import {
  Alert,
  Button,
  GestureResponderEvent,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';

export function AcceptScreen(props: {
  designApi: string;
  designId: string;
  token: string;
  onClose: () => void;
}) {
  const { designApi, designId, token, onClose } = props;
  const [signerName, setSignerName] = useState('');
  const [signerEmail, setSignerEmail] = useState('');
  const [strokes, setStrokes] = useState<string[]>([]);
  const [live, setLive] = useState('');
  const liveRef = useRef('');
  const padRef = useRef<View>(null);
  const [busy, setBusy] = useState(false);

  const onStart = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    liveRef.current = `${locationX},${locationY}`;
    setLive(liveRef.current);
  };

  const onMove = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    liveRef.current += ` ${locationX},${locationY}`;
    setLive(liveRef.current);
  };

  const onEnd = () => {
    if (liveRef.current.split(' ').length >= 2) {
      setStrokes((s) => [...s, liveRef.current]);
    }
    liveRef.current = '';
    setLive('');
  };

  const clear = () => {
    liveRef.current = '';
    setLive('');
    setStrokes([]);
  };

  const submit = async () => {
    if (!signerName.trim()) {
      Alert.alert('Name required', 'Please enter your name before signing.');
      return;
    }
    const merged =
      liveRef.current.split(' ').length >= 2 ? [...strokes, liveRef.current] : strokes;
    if (merged.length === 0) {
      Alert.alert('Signature required', 'Draw on the pad before submitting.');
      return;
    }
    liveRef.current = '';
    setLive('');
    setStrokes(merged);
    setBusy(true);
    try {
      await new Promise<void>((r) => setTimeout(r, 48));
      const b64 =
        (await captureRef(padRef, {
          format: 'png',
          quality: 0.92,
          result: 'base64',
        })) ?? '';
      if (b64.length < 80) {
        Alert.alert('Signature too small', 'Draw your signature on the pad.');
        return;
      }
      const polyLines = merged
        .map(
          (pts) =>
            `<polyline points="${pts.trim().split(/\s+/).join(' ')}" fill="none" stroke="#0f172a" stroke-width="2" />`
        )
        .join('');
      const signatureSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200">${polyLines}</svg>`;
      const url = `${designApi.replace(/\/$/, '')}/share/designs/${encodeURIComponent(designId)}/accept?t=${encodeURIComponent(token)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          signerName: signerName.trim(),
          signerEmail: signerEmail.trim() || undefined,
          signaturePng: b64,
          signatureSvg,
        }),
      });
      const json = (await res.json()) as { id?: string; digest?: string; error?: string };
      if (!res.ok) {
        Alert.alert('Accept failed', JSON.stringify(json).slice(0, 400));
        return;
      }
      Alert.alert('Thank you', `Signed. Reference ${json.id ?? 'ok'}`);
      onClose();
    } catch (e) {
      Alert.alert('Error', String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Button title="Close" onPress={onClose} />
        <Text style={styles.title}>Accept quote</Text>
      </View>
      <Text style={styles.label}>Your name</Text>
      <TextInput value={signerName} onChangeText={setSignerName} style={styles.input} placeholder="Full name" />
      <Text style={styles.label}>Email (optional)</Text>
      <TextInput
        value={signerEmail}
        onChangeText={setSignerEmail}
        style={styles.input}
        placeholder="you@example.com"
        autoCapitalize="none"
      />
      <Text style={styles.label}>Sign with your finger</Text>
      <View
        ref={padRef}
        collapsable={false}
        style={styles.pad}
        onTouchStart={onStart}
        onTouchMove={onMove}
        onTouchEnd={onEnd}
      >
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
          {strokes.map((pts, i) => (
            <Polyline key={i} points={pts} fill="none" stroke="#0f172a" strokeWidth={2} />
          ))}
          {live ? <Polyline points={live} fill="none" stroke="#0f172a" strokeWidth={2} /> : null}
        </Svg>
      </View>
      <View style={styles.row}>
        <Button title="Clear" onPress={clear} />
        <Button title={busy ? 'Submitting…' : 'Submit signature'} onPress={() => void submit()} disabled={busy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0f172a', padding: 12, gap: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  title: { color: '#f8fafc', fontSize: 16, fontWeight: '700', flex: 1 },
  label: { color: '#94a3b8', fontSize: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    padding: 10,
    color: '#f1f5f9',
    backgroundColor: '#1e293b',
  },
  pad: {
    height: 200,
    borderRadius: 8,
    backgroundColor: '#fff',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#475569',
  },
  row: { flexDirection: 'row', gap: 12, marginTop: 8 },
});
