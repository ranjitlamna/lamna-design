import { Button, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { sharePreviewUrl, shareQuoteUrl } from '@lamna/api-client';

export function Viewer3DScreen({
  webOrigin,
  designId,
  shareToken,
  mode = '3d',
  onClose,
}: {
  webOrigin: string;
  designId: string;
  shareToken: string;
  mode?: '3d' | 'quote';
  onClose: () => void;
}) {
  const uri = mode === 'quote' ? shareQuoteUrl(webOrigin, designId, shareToken) : sharePreviewUrl(webOrigin, designId, shareToken);
  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Button title="Close" onPress={onClose} />
        <Text style={styles.title}>{mode === 'quote' ? 'Quote (share)' : '3D preview'}</Text>
      </View>
      <WebView source={{ uri }} style={{ flex: 1 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#0f172a' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, paddingTop: 48 },
  title: { color: '#f8fafc', fontSize: 15, fontWeight: '600' },
});
