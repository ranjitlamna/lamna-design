import { useState } from 'react';
import { Button, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

/**
 * First-slice "measure and place" surface: records target module dimensions and
 * keeps a place for a future AR session (ARKit / ARCore) using the same REST +
 * share-token flow as the rest of the app.
 */
export function MeasureScreen({
  onClose,
  designName,
}: {
  onClose: () => void;
  designName: string;
}) {
  const [w, setW] = useState('600');
  const [d, setD] = useState('550');
  const [h, setH] = useState('2100');
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Button title="Back" onPress={onClose} />
        <Text style={styles.title}>Measure (beta)</Text>
      </View>
      <Text style={styles.p}>
        Placeholder for a single catalog module: enter sizes in millimetres. A native AR measure flow can replace
        these fields later using the same data model.
      </Text>
      <Text style={styles.muted}>Design: {designName}</Text>
      <Field label="Width (mm)" value={w} onChangeText={setW} />
      <Field label="Depth (mm)" value={d} onChangeText={setD} />
      <Field label="Height (mm)" value={h} onChangeText={setH} />
      <Text style={styles.muted}>
        {Platform.OS === 'ios'
          ? 'ARKit: use the system Measure app, then type results here until we embed a session.'
          : 'ARCore: use Google Measure or a laser meter; values stay local in this build.'}
      </Text>
      <Text style={styles.muted}>
        Future: this screen will start an AR session and write dimensions back into a catalog placement draft.
      </Text>
    </View>
  );
}

function Field({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
}) {
  return (
    <View style={{ marginBottom: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType="numeric"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0f172a', padding: 12, gap: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  title: { color: '#f8fafc', fontSize: 16, fontWeight: '700' },
  p: { color: '#cbd5e1', fontSize: 13, lineHeight: 18 },
  muted: { color: '#64748b', fontSize: 11, marginTop: 4 },
  label: { color: '#94a3b8', fontSize: 12, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    padding: 10,
    color: '#f1f5f9',
    backgroundColor: '#1e293b',
  },
});
