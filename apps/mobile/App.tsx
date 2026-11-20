import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  KeyboardAvoidingView,
  Linking,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import { createShareToken, sharePreviewUrl, shareQuoteUrl, parseLamnaDeepLink } from '@lamna/api-client';
import { TourScreen } from './TourScreen';
import { AcceptScreen } from './AcceptScreen';
import { Viewer3DScreen } from './Viewer3DScreen';
import { MeasureScreen } from './MeasureScreen';

const TOKEN_KEY = 'lamna_jwt';
const API_DESIGN_KEY = 'lamna_design_api';
const API_AUTH_KEY = 'lamna_auth_api';
const WEB_ORIGIN_KEY = 'lamna_web_origin';

type Screen =
  | 'login'
  | 'list'
  | 'detail'
  | 'webview'
  | 'tour_native'
  | 'accept_native'
  | 'viewer_3d'
  | 'quote_web'
  | 'measure';

interface DesignSummary {
  id: string;
  name: string;
}

function extraConfig(): {
  authApi: string;
  designApi: string;
  webOrigin: string;
} {
  const e = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;
  return {
    authApi: e.lamnaAuthApiUrl ?? 'http://localhost:5000/api',
    designApi: e.lamnaDesignApiUrl ?? 'http://localhost:3000/api/v1',
    webOrigin: e.lamnaWebOrigin ?? 'http://localhost:5173',
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

export default function App() {
  const cfg = useMemo(() => extraConfig(), []);
  const [screen, setScreen] = useState<Screen>('login');
  const [authApi, setAuthApi] = useState(cfg.authApi);
  const [designApi, setDesignApi] = useState(cfg.designApi);
  const [webOrigin, setWebOrigin] = useState(cfg.webOrigin);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [designs, setDesigns] = useState<DesignSummary[]>([]);
  const [selected, setSelected] = useState<DesignSummary | null>(null);
  const [detailText, setDetailText] = useState('');
  const [webviewUri, setWebviewUri] = useState<string | null>(null);
  const [tourId, setTourId] = useState('');
  const [busy, setBusy] = useState(false);
  const [nativeNav, setNativeNav] = useState<
    | null
    | { kind: 'tour'; design: DesignSummary; token: string; tourId: string }
    | { kind: 'accept'; design: DesignSummary; token: string }
    | { kind: 'viewer'; design: DesignSummary; token: string }
    | { kind: 'quote'; design: DesignSummary; token: string }
    | { kind: 'measure'; design: DesignSummary }
  >(null);

  const persistUrls = useCallback(async () => {
    await SecureStore.setItemAsync(API_AUTH_KEY, authApi);
    await SecureStore.setItemAsync(API_DESIGN_KEY, designApi);
    await SecureStore.setItemAsync(WEB_ORIGIN_KEY, webOrigin);
  }, [authApi, designApi, webOrigin]);

  const loadSession = useCallback(async () => {
    const [t, a, d, w] = await Promise.all([
      SecureStore.getItemAsync(TOKEN_KEY),
      SecureStore.getItemAsync(API_AUTH_KEY),
      SecureStore.getItemAsync(API_DESIGN_KEY),
      SecureStore.getItemAsync(WEB_ORIGIN_KEY),
    ]);
    if (t) setToken(t);
    if (a) setAuthApi(a);
    if (d) setDesignApi(d);
    if (w) setWebOrigin(w);
    if (t) setScreen('list');
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const login = useCallback(async () => {
    setBusy(true);
    try {
      await persistUrls();
      const id = identifier.trim();
      const body = EMAIL_RE.test(id) ? { email: id, password } : { phone: id.replace(/\D/g, ''), password };
      const res = await fetch(`${authApi.replace(/\/$/, '')}/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(body),
      });
      const json = (await res.json()) as { token?: string };
      if (!res.ok || !json.token) {
        setDetailText(`Login failed ${res.status}\n${JSON.stringify(json).slice(0, 400)}`);
        return;
      }
      await SecureStore.setItemAsync(TOKEN_KEY, json.token);
      setToken(json.token);
      setScreen('list');
      setDetailText('');
    } catch (e) {
      setDetailText(String(e));
    } finally {
      setBusy(false);
    }
  }, [authApi, identifier, password, persistUrls]);

  const fetchDesigns = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try {
      const res = await fetch(`${designApi.replace(/\/$/, '')}/designs?limit=50`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json()) as { items?: DesignSummary[] };
      setDesigns(json.items ?? []);
    } catch (e) {
      setDetailText(String(e));
    } finally {
      setBusy(false);
    }
  }, [designApi, token]);

  useEffect(() => {
    if (screen === 'list' && token) void fetchDesigns();
  }, [screen, token, fetchDesigns]);

  const issueShareToken = useCallback(
    async (scope: 'preview' | 'tour', design: DesignSummary) => {
      if (!token) return null;
      if (scope === 'tour' && !tourId.trim()) {
        Alert.alert('Tour id required', 'Enter the tour id from the design before opening the tour WebView.');
        return null;
      }
      setBusy(true);
      try {
        const body =
          scope === 'tour'
            ? { scope: 'tour' as const, tourId: tourId.trim() }
            : { scope: 'preview' as const };
        const json = await createShareToken(designApi, token, design.id, body);
        if (!json.token) {
          setDetailText(`Share failed\n${JSON.stringify(json).slice(0, 400)}`);
          return null;
        }
        return json.token;
      } catch (e) {
        setDetailText(String(e));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [designApi, token, tourId]
  );

  const openShare = useCallback(
    async (scope: 'preview' | 'tour', design: DesignSummary) => {
      const t = await issueShareToken(scope, design);
      if (!t) return;
      const base = webOrigin.replace(/\/$/, '');
      const uri =
        scope === 'tour'
          ? `${base}/share/${design.id}/tour/${encodeURIComponent(tourId.trim())}?t=${encodeURIComponent(t)}`
          : sharePreviewUrl(webOrigin, design.id, t);
      setWebviewUri(uri);
      setScreen('webview');
    },
    [issueShareToken, tourId, webOrigin]
  );

  const open3DNative = useCallback(
    async (design: DesignSummary) => {
      const t = await issueShareToken('preview', design);
      if (!t) return;
      setNativeNav({ kind: 'viewer', design, token: t });
      setScreen('viewer_3d');
    },
    [issueShareToken]
  );

  const openQuoteWeb = useCallback(
    async (design: DesignSummary) => {
      const t = await issueShareToken('preview', design);
      if (!t) return;
      setWebviewUri(shareQuoteUrl(webOrigin, design.id, t));
      setScreen('quote_web');
    },
    [issueShareToken, webOrigin]
  );

  const openTourNative = useCallback(
    async (design: DesignSummary) => {
      const t = await issueShareToken('tour', design);
      if (!t) return;
      setNativeNav({ kind: 'tour', design, token: t, tourId: tourId.trim() });
      setScreen('tour_native');
    },
    [issueShareToken, tourId]
  );

  const openAcceptNative = useCallback(
    async (design: DesignSummary) => {
      const t = await issueShareToken('preview', design);
      if (!t) return;
      setNativeNav({ kind: 'accept', design, token: t });
      setScreen('accept_native');
    },
    [issueShareToken]
  );

  const loadDetail = useCallback(
    async (design: DesignSummary) => {
      if (!token) return;
      setBusy(true);
      setSelected(design);
      try {
        const res = await fetch(`${designApi.replace(/\/$/, '')}/designs/${design.id}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const text = await res.text();
        setDetailText(`${res.status}\n${text.slice(0, 8000)}`);
        setScreen('detail');
      } catch (e) {
        setDetailText(String(e));
      } finally {
        setBusy(false);
      }
    },
    [designApi, token]
  );

  const applyDeepLink = useCallback(
    (url: string | null) => {
      if (!url) return;
      const parsed = parseLamnaDeepLink(url);
      if (!parsed) return;
      const design: DesignSummary = { id: parsed.designId, name: parsed.designId };
      if (parsed.view === 'preview') {
        void open3DNative(design);
        return;
      }
      void loadDetail(design);
    },
    [loadDetail, open3DNative]
  );

  useEffect(() => {
    void Linking.getInitialURL().then(applyDeepLink);
    const sub = Linking.addEventListener('url', ({ url }) => applyDeepLink(url));
    return () => sub.remove();
  }, [applyDeepLink]);

  const logout = useCallback(async () => {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    setToken('');
    setDesigns([]);
    setSelected(null);
    setWebviewUri(null);
    setNativeNav(null);
    setScreen('login');
  }, []);

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        {screen === 'login' && (
          <ScrollView contentContainerStyle={styles.scroll}>
            <Text style={styles.title}>Lamna Mobile</Text>
            <Text style={styles.hint}>
              Uses the same LamnaPlus login as the web app. After sign-in you get a read-only design list,
              JSON detail, and an in-app WebView for share links (preview / tour) including customer quote
              accept flows hosted on the web shell.
            </Text>
            <Field label="Auth API base" value={authApi} onChangeText={setAuthApi} />
            <Field label="Design API base" value={designApi} onChangeText={setDesignApi} />
            <Field label="Web origin (share pages)" value={webOrigin} onChangeText={setWebOrigin} />
            <Field label="Email or phone" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" />
            <Field label="Password" value={password} onChangeText={setPassword} secure />
            <Button title={busy ? 'Signing in…' : 'Sign in'} onPress={() => void login()} disabled={busy} />
            <Button title="Save API URLs" onPress={() => void persistUrls()} />
            {detailText ? <Text style={styles.err}>{detailText}</Text> : null}
          </ScrollView>
        )}

        {screen === 'list' && (
          <ScrollView contentContainerStyle={styles.scroll}>
            <View style={styles.rowBetween}>
              <Text style={styles.title}>Designs</Text>
              <Button title="Logout" onPress={() => void logout()} />
            </View>
            <Button title={busy ? 'Loading…' : 'Refresh list'} onPress={() => void fetchDesigns()} />
            {designs.map((d) => (
              <View key={d.id} style={styles.card}>
                <Text style={styles.cardTitle}>{d.name}</Text>
                <Text style={styles.mono}>{d.id}</Text>
                <View style={styles.row}>
                  <Button title="JSON detail" onPress={() => void loadDetail(d)} />
                  <Button title="Preview (WebView)" onPress={() => void openShare('preview', d)} />
                </View>
                <TextInput
                  placeholder="tour id (for tour WebView)"
                  value={tourId}
                  onChangeText={setTourId}
                  style={styles.input}
                  autoCapitalize="none"
                />
                <Button
                title="Tour (WebView)"
                onPress={() => void openShare('tour', d)}
                disabled={!tourId.trim()}
              />
                  <Button
                    title="Tour (native)"
                    onPress={() => void openTourNative(d)}
                    disabled={!tourId.trim()}
                  />
                  <Button title="Accept quote (native)" onPress={() => void openAcceptNative(d)} />
                  <Button title="3D (native WebView)" onPress={() => void open3DNative(d)} />
                  <Button title="Share quote (web)" onPress={() => void openQuoteWeb(d)} />
                  <Button
                    title="Measure (AR beta)"
                    onPress={() => {
                      setNativeNav({ kind: 'measure', design: d });
                      setScreen('measure');
                    }}
                  />
              </View>
            ))}
          </ScrollView>
        )}

        {screen === 'detail' && selected && (
          <ScrollView contentContainerStyle={styles.scroll}>
            <View style={styles.rowBetween}>
              <Text style={styles.title}>{selected.name}</Text>
              <Button title="Back" onPress={() => setScreen('list')} />
            </View>
            <Text style={styles.mono}>{detailText}</Text>
          </ScrollView>
        )}

        {screen === 'tour_native' && nativeNav?.kind === 'tour' && (
          <View style={{ flex: 1 }}>
            <TourScreen
              designApi={designApi}
              designId={nativeNav.design.id}
              tourId={nativeNav.tourId}
              token={nativeNav.token}
              onClose={() => {
                setNativeNav(null);
                setScreen('list');
              }}
            />
          </View>
        )}

        {screen === 'accept_native' && nativeNav?.kind === 'accept' && (
          <View style={{ flex: 1 }}>
            <AcceptScreen
              designApi={designApi}
              designId={nativeNav.design.id}
              token={nativeNav.token}
              onClose={() => {
                setNativeNav(null);
                setScreen('list');
              }}
            />
          </View>
        )}

        {screen === 'viewer_3d' && nativeNav?.kind === 'viewer' && (
          <Viewer3DScreen
            webOrigin={webOrigin}
            designId={nativeNav.design.id}
            shareToken={nativeNav.token}
            mode="3d"
            onClose={() => {
              setNativeNav(null);
              setScreen('list');
            }}
          />
        )}

        {screen === 'quote_web' && webviewUri && (
          <View style={{ flex: 1 }}>
            <View style={styles.rowBetween}>
              <Button
                title="Close"
                onPress={() => {
                  setWebviewUri(null);
                  setScreen('list');
                }}
              />
            </View>
            <WebView source={{ uri: webviewUri }} style={{ flex: 1 }} />
          </View>
        )}

        {screen === 'measure' && nativeNav?.kind === 'measure' && (
          <MeasureScreen designName={nativeNav.design.name} onClose={() => { setNativeNav(null); setScreen('list'); }} />
        )}

        {screen === 'webview' && webviewUri && (
          <View style={{ flex: 1 }}>
            <View style={styles.rowBetween}>
              <Button
                title="Close"
                onPress={() => {
                  setWebviewUri(null);
                  setScreen(selected ? 'detail' : 'list');
                }}
              />
            </View>
            <WebView source={{ uri: webviewUri }} style={{ flex: 1 }} />
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  secure,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  secure?: boolean;
  autoCapitalize?: 'none' | 'sentences';
}) {
  return (
    <View style={{ marginBottom: 8 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry={secure}
        autoCapitalize={autoCapitalize ?? 'none'}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0f172a' },
  scroll: { padding: 16, gap: 8, paddingBottom: 32 },
  title: { fontSize: 20, fontWeight: '700', color: '#f8fafc' },
  hint: { color: '#94a3b8', fontSize: 13, lineHeight: 18 },
  label: { color: '#cbd5e1', fontSize: 12, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 8,
    padding: 10,
    color: '#f1f5f9',
    backgroundColor: '#1e293b',
  },
  mono: { fontFamily: 'monospace', color: '#e2e8f0', fontSize: 11 },
  err: { color: '#fca5a5', fontSize: 12 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  card: {
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    padding: 12,
    marginTop: 10,
    backgroundColor: '#1e293b',
  },
  cardTitle: { color: '#f8fafc', fontSize: 16, fontWeight: '600' },
});
