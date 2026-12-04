import { useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker, type MapPressEvent } from "react-native-maps";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "../auth";
import { getReports, request, type Report, type ReportInput, type Verdict } from "../api";

type Point = { latitude: number; longitude: number };
const initialRegion = { latitude: 10.7769, longitude: 106.7009, latitudeDelta: 0.16, longitudeDelta: 0.16 };
const message = (error: unknown) => error instanceof Error ? error.message : "Có lỗi xảy ra. Vui lòng thử lại.";

function Button({ title, onPress, secondary = false, disabled = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable>;
}

function Login() {
  const [register, setRegister] = useState(false);
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit() {
    if (!email.trim() || !password || (register && !name.trim())) { setError("Vui lòng điền đầy đủ thông tin."); return; }
    setBusy(true); setError("");
    try {
      const result = register ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password }) : await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) setError(result.error.message || "Không thể đăng nhập. Vui lòng thử lại.");
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <SafeAreaView style={styles.page}><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}><ScrollView contentContainerStyle={styles.login} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>CÙNG NHAU ĐI AN TOÀN</Text><Text style={styles.title}>Bản đồ ngập</Text><Text style={styles.subtitle}>Xem và chia sẻ tình hình ngập cùng cộng đồng.</Text>
    <Text style={styles.heading}>{register ? "Tạo tài khoản" : "Đăng nhập"}</Text>
    {register && <TextInput accessibilityLabel="Họ và tên" style={styles.input} placeholder="Họ và tên" value={name} onChangeText={setName} />}
    <TextInput accessibilityLabel="Email" style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
    <TextInput accessibilityLabel="Mật khẩu" style={styles.input} placeholder="Mật khẩu" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button title={busy ? "Đang xử lý…" : register ? "Đăng ký" : "Đăng nhập"} onPress={submit} disabled={busy} />
    <Button secondary title={register ? "Đã có tài khoản? Đăng nhập" : "Chưa có tài khoản? Đăng ký"} onPress={() => { setRegister(!register); setError(""); }} />
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

function ReportForm({ point, onCancel, onSaved }: { point: Point; onCancel: () => void; onSaved: () => void }) {
  const [address, setAddress] = useState(""); const [depth, setDepth] = useState(""); const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<string>(); const [error, setError] = useState("");
  const mutation = useMutation({ mutationFn: (input: ReportInput) => request("/api/reports", "POST", input), onSuccess: onSaved, onError: (e) => setError(message(e)) });
  async function choosePhoto(camera: boolean) {
    try {
      const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError("Cần cấp quyền truy cập ảnh hoặc máy ảnh để thêm ảnh."); return; }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], base64: true, quality: 0.7 };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const image = result.assets[0]; const mime = image.mimeType || "image/jpeg";
      if (!image.base64 || !["image/jpeg", "image/png", "image/webp"].includes(mime)) { setError("Vui lòng chọn ảnh JPEG, PNG hoặc WebP."); return; }
      if (image.base64.length * 3 / 4 > 2 * 1024 * 1024) { setError("Ảnh vượt quá 2 MiB. Vui lòng chọn ảnh nhỏ hơn."); return; }
      setPhoto(`data:${mime};base64,${image.base64}`); setError("");
    } catch (e) { setError(message(e)); }
  }
  function submit() {
    const level = Number(depth);
    if (!address.trim() || address.trim().length > 300) { setError("Nhập địa điểm, tối đa 300 ký tự."); return; }
    if (!/^\d+$/.test(depth) || !Number.isInteger(level) || level < 0 || level > 500) { setError("Mức nước phải là số nguyên từ 0 đến 500 cm."); return; }
    setError(""); mutation.mutate({ ...point, address: address.trim(), waterLevelCm: level, description: description.trim(), ...(photo ? { photoData: photo } : {}) });
  }
  return <SafeAreaView style={styles.page}><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}><ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
    <Text style={styles.heading}>Báo điểm ngập</Text><Text style={styles.subtitle}>Vị trí: {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}</Text>
    <Text style={styles.label}>Tên đường hoặc địa điểm *</Text><TextInput accessibilityLabel="Địa điểm" style={styles.input} value={address} onChangeText={setAddress} placeholder="Ví dụ: gần chợ Bình Tây" maxLength={300} />
    <Text style={styles.label}>Mức nước ước lượng (cm) *</Text><TextInput accessibilityLabel="Mức nước" style={styles.input} value={depth} onChangeText={setDepth} keyboardType="number-pad" placeholder="Từ 0 đến 500" />
    <Text style={styles.label}>Mô tả</Text><TextInput accessibilityLabel="Mô tả" style={[styles.input, styles.multiline]} value={description} onChangeText={setDescription} multiline maxLength={2000} placeholder="Thông tin thêm về điểm ngập" />
    <Text style={styles.label}>Ảnh hiện trường (tối đa 2 MiB)</Text><View style={styles.row}><Button secondary title="Chọn ảnh" onPress={() => void choosePhoto(false)} /><Button secondary title="Chụp ảnh" onPress={() => void choosePhoto(true)} /></View>
    {photo && <Button secondary title="Đã thêm ảnh · Bỏ ảnh" onPress={() => setPhoto(undefined)} />}
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button title={mutation.isPending ? "Đang gửi…" : "Gửi báo cáo"} onPress={submit} disabled={mutation.isPending} /><Button secondary title="Quay lại bản đồ" onPress={onCancel} disabled={mutation.isPending} />
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

function MapScreen({ userId }: { userId: string }) {
  const client = useQueryClient(); const queryKey = ["reports", userId];
  const reports = useQuery({ queryKey, queryFn: getReports });
  const [point, setPoint] = useState<Point | null>(null); const [picking, setPicking] = useState(false);
  const [form, setForm] = useState(false); const [selected, setSelected] = useState<string | null>(null);
  const map = useRef<MapView>(null);
  const current = reports.data?.find((r) => r.id === selected);
  const vote = useMutation({ mutationFn: ({ report, verdict }: { report: Report; verdict: Verdict }) => request(`/api/reports/${report.id}/verification`, report.myVerdict ? "PATCH" : "POST", { verdict }), onSuccess: () => client.invalidateQueries({ queryKey }), onError: (e) => Alert.alert("Chưa thể xác minh", message(e)) });
  async function locate() {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) { Alert.alert("Chưa có quyền vị trí", "Bạn vẫn có thể chọn điểm ngập trên bản đồ."); return; }
      const location = await Location.getCurrentPositionAsync({});
      setPoint({ latitude: location.coords.latitude, longitude: location.coords.longitude }); setPicking(false); setSelected(null);
      map.current?.animateToRegion({ latitude: location.coords.latitude, longitude: location.coords.longitude, latitudeDelta: 0.03, longitudeDelta: 0.03 });
    } catch (e) { Alert.alert("Không lấy được vị trí", message(e)); }
  }
  if (form && point) return <ReportForm point={point} onCancel={() => setForm(false)} onSaved={() => { setForm(false); setPoint(null); void client.invalidateQueries({ queryKey }); Alert.alert("Đã gửi", "Cảm ơn bạn đã chia sẻ điểm ngập."); }} />;
  return <SafeAreaView style={styles.page}><View style={styles.header}><View><Text style={styles.eyebrow}>CỘNG ĐỒNG</Text><Text style={styles.headerTitle}>Bản đồ ngập</Text></View><Pressable onPress={() => { void authClient.signOut().then(() => client.clear()); }}><Text style={styles.link}>Đăng xuất</Text></Pressable></View>
    <MapView ref={map} style={styles.map} initialRegion={initialRegion} onPress={(event: MapPressEvent) => { if (picking) { setPoint(event.nativeEvent.coordinate); setSelected(null); setPicking(false); } }}>
      {reports.data?.map((report) => <Marker key={report.id} coordinate={{ latitude: report.latitude, longitude: report.longitude }} pinColor={report.status === "RESOLVED" ? "#71817b" : "#e66c43"} title={report.address} onPress={() => { setSelected(report.id); setPoint(null); setPicking(false); }} />)}
      {point && <Marker coordinate={point} pinColor="#08796d" title="Vị trí đã chọn" />}
    </MapView>
    <ScrollView style={styles.bottom} contentContainerStyle={styles.bottomContent}>
      {picking && <Text style={styles.info}>Chạm vào bản đồ để chọn vị trí ngập.</Text>}
      {reports.isPending && <ActivityIndicator color="#08796d" />}{reports.error && <Text style={styles.error}>{message(reports.error)}</Text>}
      {current && <View style={styles.card}><Text style={styles.cardTitle}>{current.address}</Text><Text style={styles.detail}>{current.status === "RESOLVED" ? "Đã rút nước" : `Mức nước ước lượng: ${current.waterLevelCm} cm`} · Điểm AI {current.trustScore.toFixed(2)}</Text><Text style={styles.detail}>{current.description || "Chưa có mô tả."}</Text><Text style={styles.detail}>Đúng {current.confirmCount} · Sai {current.disputeCount}</Text>{!current.isOwner && <View style={styles.row}><Button secondary disabled={vote.isPending || current.myVerdict === "DUNG"} title="Xác nhận đúng" onPress={() => vote.mutate({ report: current, verdict: "DUNG" })} /><Button secondary disabled={vote.isPending || current.myVerdict === "SAI"} title="Báo sai" onPress={() => vote.mutate({ report: current, verdict: "SAI" })} /></View>}</View>}
      {point && <Text style={styles.info}>Đã chọn: {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}</Text>}
      <View style={styles.row}><Button secondary title="Chọn trên bản đồ" onPress={() => { setPicking(true); setPoint(null); setSelected(null); }} /><Button secondary title="Vị trí của tôi" onPress={() => void locate()} /></View>
      <Button title="Báo điểm ngập" disabled={!point} onPress={() => setForm(true)} /><Button secondary title="Làm mới dữ liệu" onPress={() => void reports.refetch()} />
      <Text style={styles.caption}>{reports.data?.length ?? 0} báo cáo · Chạm vào một điểm để xem chi tiết</Text>
    </ScrollView>
  </SafeAreaView>;
}

export default function Home() {
  const session = authClient.useSession();
  if (session.isPending) return <SafeAreaView style={[styles.page, styles.center]}><ActivityIndicator color="#08796d" /></SafeAreaView>;
  if (!session.data?.user) return <Login />;
  return <MapScreen userId={session.data.user.id} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f5f8f6" }, fill: { flex: 1 }, center: { justifyContent: "center", alignItems: "center" },
  login: { padding: 24, paddingTop: 70, gap: 12 }, form: { padding: 22, gap: 10 },
  eyebrow: { color: "#08796d", fontWeight: "800", fontSize: 11, letterSpacing: 1.4 }, title: { color: "#153b35", fontWeight: "800", fontSize: 38 }, subtitle: { color: "#5d716a", fontSize: 15, lineHeight: 22 }, heading: { color: "#173d36", fontSize: 23, fontWeight: "800", marginTop: 20 },
  input: { backgroundColor: "white", borderColor: "#d4e1dc", borderWidth: 1, borderRadius: 12, padding: 14, fontSize: 16, color: "#173d36" }, multiline: { minHeight: 80, textAlignVertical: "top" }, label: { fontWeight: "700", color: "#24483f", marginTop: 6 },
  button: { backgroundColor: "#08796d", borderRadius: 12, paddingVertical: 13, paddingHorizontal: 14, alignItems: "center", justifyContent: "center", marginVertical: 3 }, secondary: { backgroundColor: "#e4f1ec" }, disabled: { opacity: 0.45 }, buttonText: { color: "white", fontWeight: "700", textAlign: "center" }, secondaryText: { color: "#087065" },
  error: { color: "#b5342e", marginVertical: 4 }, info: { color: "#086f64", fontWeight: "600" }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  header: { paddingHorizontal: 20, paddingVertical: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, headerTitle: { fontSize: 23, color: "#173d36", fontWeight: "800" }, link: { color: "#08796d", fontWeight: "700" }, map: { flex: 1, minHeight: 230 }, bottom: { maxHeight: "43%" }, bottomContent: { padding: 16, gap: 5 },
  card: { backgroundColor: "white", borderRadius: 14, padding: 14, gap: 5 }, cardTitle: { fontSize: 17, fontWeight: "800", color: "#173d36" }, detail: { color: "#536b63", lineHeight: 20 }, caption: { color: "#71817b", fontSize: 12, textAlign: "center" },
});
