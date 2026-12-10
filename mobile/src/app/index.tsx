import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { Circle, Marker, Polyline, type MapPressEvent } from "react-native-maps";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authClient } from "../auth";
import { drainEstimateLine, getDigest, getFloodZones, getReports, onsiteCountLines, postOnsiteConfirm, request, zoneLines, type FloodZone, type OnsiteVerdict, type Report, type ReportInput, type Verdict } from "../api";
import { distanceM, formatDistanceM, ONSITE_RADIUS_M } from "../geo";
import { MAX_PHOTO_BYTES, compressPhoto, estimateBytesFromBase64, needsCompression } from "../photo";
import { searchPlaces, suggestionToPoint, type PlacePoint, type PlaceSuggestion } from "../places";
import { arrivalInfo, bestRouteTag, DEEP_FLOOD_CM, OFF_ROUTE_M, SPEAK_AHEAD_M, distanceToRouteM, findBestRoute, formatDistance, formatDuration, isSamePlace, routeMaxDepthCm, SAME_PLACE_M, type GeoPoint, type RouteResult } from "../routing";
import { MAX_RECORD_SECONDS, applyTranscriptToReport, transcribeAudio } from "../voice";
import { hasVietnameseVoice, speakText, stopSpeaking } from "../speech";

type Point = { latitude: number; longitude: number };
type SessionUser = { id: string };
const initialRegion = { latitude: 10.7769, longitude: 106.7009, latitudeDelta: 0.16, longitudeDelta: 0.16 };
const message = (error: unknown) => error instanceof Error ? error.message : "Có lỗi xảy ra. Vui lòng thử lại.";

/* Dia chi hien thi: bao nhanh co the khong co dia chi (chi co toa do) —
   hien toa do thay vi de trong. */
function displayAddress(report: Report): string {
  return report.address?.trim() ? report.address : `${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}`;
}

/* Chup anh cho bao nhanh: mo camera, tu nen neu anh to (giong form day
   du). Tra ve data URL, hoac null neu nguoi dung huy chup. */
async function takeQuickPhoto(): Promise<string | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error("Cần cấp quyền máy ảnh để chụp ảnh.");
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], base64: true, quality: 0.7 });
  if (result.canceled) return null;
  const image = result.assets[0];
  const mime = image.mimeType || "image/jpeg";
  if (!image.base64 || !["image/jpeg", "image/png", "image/webp"].includes(mime)) throw new Error("Ảnh chưa chụp được. Vui lòng thử lại.");
  const bytes = estimateBytesFromBase64(image.base64.length);
  if (needsCompression({ width: image.width, height: image.height, bytes })) {
    const compressed = await compressPhoto(image.uri, image.width, image.height);
    if (estimateBytesFromBase64(compressed.base64.length) > MAX_PHOTO_BYTES) throw new Error("Ảnh vẫn quá lớn sau khi nén. Vui lòng chụp ảnh khác.");
    return `data:image/jpeg;base64,${compressed.base64}`;
  }
  if (bytes > MAX_PHOTO_BYTES) throw new Error("Ảnh vượt quá 2 MiB. Vui lòng chọn ảnh nhỏ hơn.");
  return `data:${mime};base64,${image.base64}`;
}

// Màu theo bản web mới: xanh navy đậm, giọt nước cyan, chữ to, nút to.
const NAVY = "#0A1930";
const NAVY_BUTTON = "#0B2447";
const CYAN = "#22D3EE";
const INK = "#132A3E";
const MUTED = "#5B7285";
const PAGE = "#F2F6F8";
const BORDER = "#D8E4EA";
const SECONDARY_BG = "#E3F2F7";
const ERROR = "#B3261E";
const PIN_FLOOD = "#E8590C";
const PIN_RESOLVED = "#71817B";
const PIN_PICKED = "#08796D";

// Giọt nước linh vật của bản web, vẽ bằng View (không cần thêm thư viện).
function Raindrop({ size = 44 }: { size?: number }) {
  const s = size * 0.72;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: s, height: s, backgroundColor: CYAN, borderRadius: s / 2, borderBottomRightRadius: 0, transform: [{ rotate: "-45deg" }] }} />
    </View>
  );
}

function Button({ title, onPress, secondary = false, disabled = false }: { title: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text></Pressable>;
}

// Chỉ đăng nhập — app không có đăng ký mới vì server đã đóng đăng ký công khai.
// Tài khoản do quản trị viên tạo từ trang quản trị.
function SignIn({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit() {
    if (!email.trim() || !password) { setError("Vui lòng nhập email và mật khẩu."); return; }
    setBusy(true); setError("");
    try {
      const result = await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) setError(result.error.message || "Không thể đăng nhập. Vui lòng thử lại.");
      else onDone();
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <SafeAreaView style={styles.page}><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.fill}><ScrollView contentContainerStyle={styles.login} keyboardShouldPersistTaps="handled">
    <Raindrop size={64} /><Text style={styles.eyebrow}>BẢN ĐỒ NGẬP</Text><Text style={styles.title}>Đăng nhập</Text>
    <Text style={styles.subtitle}>Đăng nhập chỉ cần khi bạn muốn xác minh báo cáo hoặc là quản trị viên. App không có đăng ký mới — tài khoản do quản trị viên tạo.</Text>
    <TextInput accessibilityLabel="Email" style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
    <TextInput accessibilityLabel="Mật khẩu" style={styles.input} placeholder="Mật khẩu" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button title={busy ? "Đang đăng nhập…" : "Đăng nhập"} onPress={submit} disabled={busy} />
    <Button secondary title="Quay lại bản đồ" onPress={onCancel} disabled={busy} />
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

function ReportForm({ point, onCancel, onSaved }: { point: Point; onCancel: () => void; onSaved: () => void }) {
  const [address, setAddress] = useState(""); const [depth, setDepth] = useState(""); const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<string>(); const [error, setError] = useState(""); const [compressing, setCompressing] = useState(false);
  const mutation = useMutation({ mutationFn: (input: ReportInput) => request("/api/reports", "POST", input), onSuccess: onSaved, onError: (e) => setError(message(e)) });
  /* Bao cao bang giong noi (08/12/2026): giu nut de ghi am (toi da 30
     giay, expo-audio .m4a), tha ra thi gui len server chuyen thanh chu
     (Groq Whisper tieng Viet) roi dien san muc nuoc + them loi noi vao
     mo ta. Nguoi dung KIEM TRA LAI truoc khi bam "Gửi báo cáo" — ban
     ghi co the nghe sai. Am thanh khong luu lai, chi gui ban ghi. */
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [recording, setRecording] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceNote, setVoiceNote] = useState("");
  const voiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  async function startVoice() {
    if (recording || voiceBusy) return;
    setVoiceNote(""); setError("");
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { setError("Cần cấp quyền micro để báo bằng giọng nói."); return; }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      voiceTimer.current = setTimeout(() => { void stopVoice(); }, MAX_RECORD_SECONDS * 1000);
    } catch (e) { setError(message(e)); }
  }
  async function stopVoice() {
    if (voiceTimer.current) { clearTimeout(voiceTimer.current); voiceTimer.current = null; }
    if (!recording) return;
    setRecording(false); setVoiceBusy(true);
    try {
      await recorder.stop();
      const uri = recorder.uri;
      if (!uri) throw new Error("Chưa ghi được âm thanh. Thử lại.");
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
      const { transcript } = await transcribeAudio(base64);
      const applied = applyTranscriptToReport(transcript, description);
      if (applied.waterLevelCm !== null) setDepth(String(applied.waterLevelCm));
      setDescription(applied.description);
      setVoiceNote(`Đã nghe: “${transcript}” — kiểm tra lại mức nước và mô tả trước khi gửi.`);
    } catch (e) { setError(message(e)); }
    finally { setVoiceBusy(false); }
  }
  async function choosePhoto(camera: boolean) {
    try {
      const permission = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { setError("Cần cấp quyền truy cập ảnh hoặc máy ảnh để thêm ảnh."); return; }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], base64: true, quality: 0.7 };
      const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const image = result.assets[0]; const mime = image.mimeType || "image/jpeg";
      if (!image.base64 || !["image/jpeg", "image/png", "image/webp"].includes(mime)) { setError("Vui lòng chọn ảnh JPEG, PNG hoặc WebP."); return; }
      // Ảnh chụp bằng camera điện thoại thường 3–10 MB, vượt giới hạn 2 MiB
      // của server: tự thu nhỏ + nén trước khi gửi, giữ nguyên nếu đã nhỏ.
      const bytes = estimateBytesFromBase64(image.base64.length);
      if (needsCompression({ width: image.width, height: image.height, bytes })) {
        setCompressing(true); setError("");
        try {
          const compressed = await compressPhoto(image.uri, image.width, image.height);
          if (estimateBytesFromBase64(compressed.base64.length) > MAX_PHOTO_BYTES) { setError("Ảnh vẫn quá lớn sau khi nén. Vui lòng chọn ảnh khác."); return; }
          setPhoto(`data:image/jpeg;base64,${compressed.base64}`); setError("");
        } finally { setCompressing(false); }
        return;
      }
      if (bytes > MAX_PHOTO_BYTES) { setError("Ảnh vượt quá 2 MiB. Vui lòng chọn ảnh nhỏ hơn."); return; }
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
    <Text style={styles.note}>Báo cáo sẽ được quản trị viên duyệt trước khi hiện lên bản đồ cho mọi người xem.</Text>
    <Text style={styles.label}>Tên đường hoặc địa điểm *</Text><TextInput accessibilityLabel="Địa điểm" style={styles.input} value={address} onChangeText={setAddress} placeholder="Ví dụ: gần chợ Bình Tây" maxLength={300} />
    <Text style={styles.label}>Mức nước ước lượng (cm) *</Text><TextInput accessibilityLabel="Mức nước" style={styles.input} value={depth} onChangeText={setDepth} keyboardType="number-pad" placeholder="Từ 0 đến 500" />
    <Text style={styles.label}>Mô tả</Text><TextInput accessibilityLabel="Mô tả" style={[styles.input, styles.multiline]} value={description} onChangeText={setDescription} multiline maxLength={2000} placeholder="Thông tin thêm về điểm ngập" />
    <Text style={styles.label}>Báo bằng giọng nói</Text>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Giữ để nói"
      onPressIn={() => void startVoice()}
      onPressOut={() => void stopVoice()}
      disabled={voiceBusy}
      style={[styles.button, styles.voiceButton, recording && styles.voiceRecording, voiceBusy && styles.disabled]}
    >
      <Text style={styles.buttonText}>
        {voiceBusy ? "Đang chuyển thành chữ…" : recording ? `Đang ghi… ${Math.round(recorderState.durationMillis / 1000)} giây (thả ra để gửi)` : "Giữ để nói"}
      </Text>
    </Pressable>
    <Text style={styles.detail}>Giữ nút, nói ví dụ “ngập sâu 30 cm ở đầu hẻm”, thả ra là app điền sẵn mức nước và mô tả. Kiểm tra lại trước khi gửi — máy có thể nghe sai số.</Text>
    {!!voiceNote && <Text style={styles.info}>{voiceNote}</Text>}
    <Text style={styles.label}>Ảnh hiện trường (tối đa 2 MiB, tự nén nếu quá lớn)</Text><View style={styles.row}><Button secondary title="Chọn ảnh" onPress={() => void choosePhoto(false)} disabled={compressing} /><Button secondary title="Chụp ảnh" onPress={() => void choosePhoto(true)} disabled={compressing} /></View>
    {photo && <Button secondary title="Đã thêm ảnh · Bỏ ảnh" onPress={() => setPhoto(undefined)} disabled={compressing} />}
    {compressing && <Text style={styles.info}>Đang nén ảnh…</Text>}
    {!!error && <Text style={styles.error}>{error}</Text>}
    <Button title={mutation.isPending ? "Đang gửi…" : "Gửi báo cáo"} onPress={submit} disabled={mutation.isPending || compressing} /><Button secondary title="Quay lại bản đồ" onPress={onCancel} disabled={mutation.isPending || compressing} />
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}

function MapScreen({ user, onSignIn }: { user: SessionUser | null; onSignIn: () => void }) {
  const client = useQueryClient(); const queryKey = ["reports", user?.id ?? "guest"];
  const reports = useQuery({ queryKey, queryFn: getReports });
  /* Vung hay ngap (05/12/2026): lop vinh vien tu bao cao that, mac
     dinh bat, dong bo lai moi 5 phut (vung chi doi khi co bao cao moi
     duoc duyet). */
  const zones = useQuery({ queryKey: ["flood-zones"], queryFn: getFloodZones, refetchInterval: 300000 });
  /* Ban tin ngap buoi sang bang AI (05/12/2026, muc 5/10 — muc cuoi):
     the o dau moi sang, tom tat tu bao cao that + du bao mua; server
     chi tao 1 lan/ngay nen app dong bo lai moi gio la du. */
  const digest = useQuery({ queryKey: ["digest"], queryFn: getDigest, refetchInterval: 3600000 });
  const [showZones, setShowZones] = useState(true);
  const [selectedZone, setSelectedZone] = useState<FloodZone | null>(null);
  const [point, setPoint] = useState<Point | null>(null); const [picking, setPicking] = useState(false);
  const [form, setForm] = useState(false); const [selected, setSelected] = useState<string | null>(null);
  /* Bao nhanh (05/12/2026): lay vi tri + chup anh la gui ngay, muc nuoc
     mac dinh 15 cm, an danh, khong can dia chi (server chap nhan bao cao
     chi co toa do). */
  const [quickOpen, setQuickOpen] = useState(false); const [quickPoint, setQuickPoint] = useState<Point | null>(null);
  const [quickPhoto, setQuickPhoto] = useState<string | undefined>(undefined);
  const [quickLevel, setQuickLevel] = useState(15); const [quickBusy, setQuickBusy] = useState(false);
  const [quickError, setQuickError] = useState("");
  const map = useRef<MapView>(null);
  const current = reports.data?.find((r) => r.id === selected);
  const vote = useMutation({ mutationFn: ({ report, verdict }: { report: Report; verdict: Verdict }) => request(`/api/reports/${report.id}/verification`, report.myVerdict ? "PATCH" : "POST", { verdict }), onSuccess: () => client.invalidateQueries({ queryKey }), onError: (e) => Alert.alert("Chưa thể xác minh", message(e)) });
  /* Xac nhan tai cho (05/12/2026): an danh, can dung gan diem (<= 200 m).
     Vi tri chi lay khi nguoi dung bam nut (khong tu xin quyen khi mo the);
     2 nut xac nhan chi hien khi dung gan, server kiem tra lai truoc khi
     ghi nhan. */
  const [myLoc, setMyLoc] = useState<Point | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [locError, setLocError] = useState("");
  async function fetchMyLoc() {
    setLocBusy(true); setLocError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) { setLocError("Bật quyền vị trí để xác nhận tại chỗ."); return; }
      const location = await Location.getCurrentPositionAsync({});
      setMyLoc({ latitude: location.coords.latitude, longitude: location.coords.longitude });
    } catch { setLocError("Chưa lấy được vị trí. Thử lại sau."); }
    finally { setLocBusy(false); }
  }
  const onsite = useMutation({
    mutationFn: ({ report, verdict, coords }: { report: Report; verdict: OnsiteVerdict; coords: Point }) =>
      postOnsiteConfirm(report.id, verdict, coords.latitude, coords.longitude),
    onSuccess: () => { void client.invalidateQueries({ queryKey }); Alert.alert("Cảm ơn", "Đã ghi nhận xác nhận của bạn."); },
    onError: (e) => Alert.alert("Chưa ghi nhận được", message(e)),
  });
  /* Tim duong tranh ngap + chi duong bang GPS (08/12/2026, nhanh
     feature/app-tim-duong-chi-duong): tim dia diem qua tuyen cong
     khai /api/geocode, tim duong qua proxy OSRM /api/map/route
     (xep hang tranh ngap nhu web), dan duong bang GPS that.
     Refs giu du lieu moi nhat cho callback watchPosition (effect chi
     chay 1 lan khi bat dau chi duong). */
  const [originText, setOriginText] = useState("Vị trí của tôi");
  const [origin, setOrigin] = useState<PlacePoint | null>(null);
  const [destText, setDestText] = useState("");
  const [dest, setDest] = useState<PlacePoint | null>(null);
  const [originSug, setOriginSug] = useState<PlaceSuggestion[]>([]);
  const [destSug, setDestSug] = useState<PlaceSuggestion[]>([]);
  const [destPicking, setDestPicking] = useState(false);
  const [routeResults, setRouteResults] = useState<RouteResult[] | null>(null);
  const [routeBusy, setRouteBusy] = useState(false);
  const [routeError, setRouteError] = useState("");
  const [navigating, setNavigating] = useState(false);
  const [myPos, setMyPos] = useState<(Point & { heading: number | null }) | null>(null);
  const [follow, setFollow] = useState(true);
  const [muted, setMuted] = useState(false);
  const [navStatus, setNavStatus] = useState("");
  const [currentInstruction, setCurrentInstruction] = useState("");
  const [locDenied, setLocDenied] = useState(false);
  const [noViVoice, setNoViVoice] = useState(false);
  const routeRef = useRef<RouteResult | null>(null);
  const destRef = useRef<PlacePoint | null>(null);
  const navigatingRef = useRef(false);
  const reportsRef = useRef<Report[]>([]);
  const followRef = useRef(true);
  const mutedRef = useRef(false);
  const spokenRef = useRef(1);
  const reroutingRef = useRef(false);
  const mapCenterRef = useRef<{ lat: number; lng: number }>({ lat: initialRegion.latitude, lng: initialRegion.longitude });
  useEffect(() => { destRef.current = dest; }, [dest]);
  useEffect(() => { navigatingRef.current = navigating; }, [navigating]);
  /* Doi diem di/diem den thi tuyen cu het hieu luc (08/12/2026): xoa
     tuyen da tinh + dung dan duong (neu dang dan) de man hinh khong
     hien sai quang duong/thoi gian cua tuyen cu cho diem moi — nguoi
     dung bam "Tìm đường" de tinh tuyen moi. Bo qua lan chay dau tien
     (luc mo app chua co tuyen). */
  const firstEndpoints = useRef(true);
  useEffect(() => {
    if (firstEndpoints.current) {
      firstEndpoints.current = false;
      return;
    }
    setRouteResults(null);
    routeRef.current = null;
    setRouteError("");
    if (navigatingRef.current) stopNavigation();
  }, [dest, origin]);
  useEffect(() => { followRef.current = follow; }, [follow]);
  useEffect(() => { mutedRef.current = muted; }, [muted]);
  useEffect(() => { reportsRef.current = reports.data ?? []; }, [reports.data]);
  /* Goi y dia diem khi go (debounce 400 ms, >= 3 ky tu; khong goi lai
     khi chu vua chon xong 1 goi y). */
  useEffect(() => {
    if (originText.trim().length < 3 || (origin && originText === origin.label)) return;
    const t = setTimeout(() => {
      void searchPlaces(originText, mapCenterRef.current).then(setOriginSug).catch(() => setOriginSug([]));
    }, 400);
    return () => clearTimeout(t);
  }, [originText, origin]);
  useEffect(() => {
    if (destText.trim().length < 3 || (dest && destText === dest.label)) return;
    const t = setTimeout(() => {
      void searchPlaces(destText, mapCenterRef.current).then(setDestSug).catch(() => setDestSug([]));
    }, 400);
    return () => clearTimeout(t);
  }, [destText, dest]);
  function activeFloods(): { latitude: number; longitude: number; waterLevelCm: number }[] {
    return reportsRef.current
      .filter((r) => r.status !== "RESOLVED")
      .map((r) => ({ latitude: r.latitude, longitude: r.longitude, waterLevelCm: r.waterLevelCm }));
  }
  async function findRoute(fromOverride?: GeoPoint) {
    const to = destRef.current;
    if (!to) { setRouteError("Chọn điểm đến trước đã."); return; }
    setRouteBusy(true); setRouteError(""); setNavStatus("");
    try {
      let from: GeoPoint;
      if (fromOverride) {
        from = fromOverride;
      } else if (origin) {
        from = { lat: origin.lat, lng: origin.lng, label: origin.label };
      } else {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!permission.granted) {
          setLocDenied(true);
          throw new Error("Chưa có quyền vị trí. Bật quyền vị trí để dùng “Vị trí của tôi”, hoặc gõ điểm đi vào ô tìm kiếm.");
        }
        const location = await Location.getCurrentPositionAsync({});
        from = { lat: location.coords.latitude, lng: location.coords.longitude, label: "Vị trí của tôi" };
      }
      /* Diem di trung diem den (09/12/2026): khong goi OSRM lay tuyen
         0 m · 0 phut roi hien nut dan duong — bao thang, khong tinh tuyen. */
      if (isSamePlace(from, to)) {
        setRouteError("Điểm đi trùng điểm đến — chọn hai địa điểm khác nhau.");
        setRouteResults(null); routeRef.current = null;
        return;
      }
      const ranked = await findBestRoute(from, { lat: to.lat, lng: to.lng, label: to.label }, activeFloods());
      setRouteResults(ranked);
      routeRef.current = ranked[0];
      map.current?.fitToCoordinates(
        ranked[0].geometry.map(([latitude, longitude]) => ({ latitude, longitude })),
        { edgePadding: { top: 60, right: 40, bottom: 60, left: 40 }, animated: true },
      );
    } catch (e) {
      setRouteError(message(e)); setRouteResults(null); routeRef.current = null;
    } finally { setRouteBusy(false); }
  }
  async function beginWatch() {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      setLocDenied(true);
      setNavStatus("Chưa có quyền vị trí nên chỉ hiện tuyến đường tĩnh. Mở Cài đặt → Bản đồ ngập → Vị trí → chọn “Khi dùng ứng dụng”, rồi bấm “Bắt đầu chỉ đường” lại.");
      return;
    }
    setLocDenied(false);
    setNavigating(true); setFollow(true); setNavStatus("");
    spokenRef.current = 1;
    const steps = routeRef.current?.steps ?? [];
    if (steps.length > 0) {
      setCurrentInstruction(steps[0].instruction);
      void speakText(steps[0].instruction, mutedRef.current);
    }
    void hasVietnameseVoice().then((v) => setNoViVoice(v === false));
  }
  /* Xin quyen vi tri TRUOC khi bat dau chi duong, kem giai thich ro
     app dung GPS de lam gi; tu choi thi van giu tuyen tinh + huong dan
     bat quyen, khong crash, khong trang ban do. */
  function startNavigation() {
    if (!routeRef.current || !destRef.current) { setRouteError("Tìm đường trước đã."); return; }
    /* Phong tuyen 0 m (09/12/2026): diem di trung diem den thi khong
       dan duong — findRoute da chan truoc, day la lop phong thu. */
    if (routeRef.current.distanceM < SAME_PLACE_M) { setRouteError("Điểm đi trùng điểm đến — chọn hai địa điểm khác nhau."); return; }
    Alert.alert(
      "Chỉ đường theo vị trí thật",
      "App sẽ dùng GPS liên tục trong lúc bạn chạy xe để vẽ mũi tên theo vị trí thật và đọc chỉ dẫn rẽ. Vị trí chỉ dùng trên máy của bạn, không gửi lên server.",
      [
        { text: "Để sau", style: "cancel" },
        { text: "Cho phép và bắt đầu", onPress: () => void beginWatch() },
      ],
    );
  }
  function stopNavigation() {
    setNavigating(false); setNavStatus(""); setCurrentInstruction("");
    void stopSpeaking();
  }
  /* Theo doi GPS khi dang chi duong: BestForNavigation, cap nhat moi
     ~5 m. Mui ten xoay theo huong di, ban do di theo nguoi dung (keo
     ban do thi tam theo doi, bam nut "Về vị trí của tôi" de theo lai).
     Lech tuyen > 50 m thi tinh lai tu vi tri hien tai; cach dich
     <= 50 m thi dung lai + bao "Đã đến nơi". */
  useEffect(() => {
    if (!navigating) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;
    const onLoc = async (loc: Location.LocationObject) => {
      const lat = loc.coords.latitude;
      const lng = loc.coords.longitude;
      const heading = typeof loc.coords.heading === "number" ? loc.coords.heading : null;
      setMyPos({ latitude: lat, longitude: lng, heading });
      if (followRef.current) {
        map.current?.animateToRegion({ latitude: lat, longitude: lng, latitudeDelta: 0.01, longitudeDelta: 0.01 });
      }
      const to = destRef.current;
      const route = routeRef.current;
      if (!to || !route) return;
      const info = arrivalInfo(lat, lng, to, route.geometry);
      if (info) {
        /* Den noi bang diem cuoi that cua tuyen thi giai thich khoang
           cach con lai toi ghim dich (09/12/2026): vd den cuoi tuyen
           Le Thai To nhung ghim Ho Hoan Kiem giua ho con cach 118 m.
           Ghi chu giu lai trong the tim duong (navStatus hien ca khi
           khong dan duong nua), khong chi doc 1 lan. */
        const note =
          info.via === "routeEnd" && info.remainingM >= 10
            ? `Đã đến nơi. Còn cách điểm đã chọn khoảng ${formatDistance(info.remainingM)}.`
            : "Đã đến nơi.";
        setNavStatus(note);
        setCurrentInstruction("Đã đến nơi");
        void speakText(note, mutedRef.current);
        setNavigating(false);
        return;
      }
      if (!reroutingRef.current && distanceToRouteM(lat, lng, route.geometry) > OFF_ROUTE_M) {
        reroutingRef.current = true;
        setNavStatus("Đang tính lại tuyến…");
        try {
          const ranked = await findBestRoute(
            { lat, lng, label: "Vị trí của tôi" },
            { lat: to.lat, lng: to.lng, label: to.label },
            activeFloods(),
          );
          if (cancelled) return;
          setRouteResults(ranked);
          routeRef.current = ranked[0];
          spokenRef.current = 1;
          setNavStatus("");
          const steps = ranked[0].steps;
          if (steps.length > 0) {
            setCurrentInstruction(steps[0].instruction);
            void speakText(steps[0].instruction, mutedRef.current);
          }
        } catch {
          if (!cancelled) setNavStatus("Không tính lại được tuyến. Tuyến cũ vẫn hiện trên bản đồ.");
        } finally {
          reroutingRef.current = false;
        }
        return;
      }
      const steps = route.steps;
      const idx = spokenRef.current;
      if (idx < steps.length) {
        const step = steps[idx];
        if (distanceM(lat, lng, step.at[0], step.at[1]) <= SPEAK_AHEAD_M) {
          spokenRef.current = idx + 1;
          setCurrentInstruction(step.instruction);
          void speakText(step.instruction, mutedRef.current);
        }
      }
    };
    void (async () => {
      try {
        sub = await Location.watchPositionAsync(
          { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5 },
          (loc) => { if (!cancelled) void onLoc(loc); },
          (reason) => { if (!cancelled) setNavStatus(`Không theo dõi được vị trí: ${reason}`); },
        );
      } catch {
        if (!cancelled) setNavStatus("Không theo dõi được vị trí. Tuyến đường tĩnh vẫn hiện trên bản đồ.");
      }
    })();
    return () => { cancelled = true; sub?.remove(); };
  }, [navigating]);
  async function submitQuick(point: Point, photoData: string | undefined, level: number) {
    setQuickBusy(true); setQuickError("");
    try {
      await request("/api/reports", "POST", { ...point, address: "", waterLevelCm: level, ...(photoData ? { photoData } : {}) });
      setQuickOpen(false); setQuickPoint(null); setQuickPhoto(undefined);
      void client.invalidateQueries({ queryKey });
      Alert.alert("Đã gửi", "Báo cáo của bạn đang chờ duyệt. Cảm ơn bạn đã chia sẻ!");
    } catch (e) {
      /* Gui loi: mo bang nhanh de nguoi dung thay loi va bam gui lai. */
      setQuickError(message(e)); setQuickOpen(true);
    } finally { setQuickBusy(false); }
  }
  async function startQuick() {
    setQuickError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) { Alert.alert("Chưa có quyền vị trí", "Cho phép app dùng vị trí để báo nhanh, hoặc chọn điểm trên bản đồ."); return; }
      const location = await Location.getCurrentPositionAsync({});
      const point = { latitude: location.coords.latitude, longitude: location.coords.longitude };
      setQuickPoint(point); setQuickLevel(15); setQuickPhoto(undefined);
      /* Mo camera ngay: chup xong la gui luon voi muc 15 cm, khong can
         bam them. Huy chup thi mo bang nhanh de gui khong anh. */
      const photo = await takeQuickPhoto();
      if (photo) { await submitQuick(point, photo, 15); return; }
      setQuickOpen(true);
    } catch (e) { Alert.alert("Chưa báo nhanh được", message(e)); }
  }
  async function locate() {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) { Alert.alert("Chưa có quyền vị trí", "Bạn vẫn có thể chọn điểm ngập trên bản đồ."); return; }
      const location = await Location.getCurrentPositionAsync({});
      setPoint({ latitude: location.coords.latitude, longitude: location.coords.longitude }); setPicking(false); setSelected(null);
      map.current?.animateToRegion({ latitude: location.coords.latitude, longitude: location.coords.longitude, latitudeDelta: 0.03, longitudeDelta: 0.03 });
    } catch (e) { Alert.alert("Không lấy được vị trí", message(e)); }
  }
  async function signOut() {
    await authClient.signOut(); client.clear();
  }
  if (form && point) return <ReportForm point={point} onCancel={() => setForm(false)} onSaved={() => { setForm(false); setPoint(null); void client.invalidateQueries({ queryKey }); Alert.alert("Đã gửi", "Báo cáo của bạn đang chờ duyệt. Cảm ơn bạn đã chia sẻ!"); }} />;
  /* Bang bao nhanh: chi hien khi chup bi huy hoac gui loi — nguoi dung
     van gui duoc khong anh, doi muc nuoc, chup lai anh. */
  if (quickOpen && quickPoint) return <SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
    <Text style={styles.heading}>Báo nhanh</Text>
    <Text style={styles.subtitle}>Vị trí: {quickPoint.latitude.toFixed(5)}, {quickPoint.longitude.toFixed(5)}</Text>
    <Text style={styles.note}>Đang đi đường, thấy ngập là báo ngay — không cần gõ gì. Báo cáo ẩn danh, quản trị viên duyệt rồi mới hiện lên bản đồ.</Text>
    <Text style={styles.label}>Mức nước ước lượng (cm)</Text>
    <View style={styles.row}>{[10, 25, 45].map((cm) => (
      <Pressable key={cm} onPress={() => setQuickLevel(cm)} style={[styles.chip, quickLevel === cm && styles.chipSelected]}>
        <Text style={[styles.chipText, quickLevel === cm && styles.chipTextSelected]}>{cm} cm</Text>
      </Pressable>
    ))}</View>
    <Text style={styles.label}>Ảnh hiện trường (không bắt buộc)</Text>
    <View style={styles.row}>
      <Button secondary title={quickPhoto ? "Đã thêm ảnh · Chụp lại" : "Chụp ảnh"} disabled={quickBusy} onPress={() => void takeQuickPhoto().then((photo) => { if (photo) setQuickPhoto(photo); }).catch((e) => setQuickError(message(e)))} />
      {quickPhoto && <Button secondary title="Bỏ ảnh" disabled={quickBusy} onPress={() => setQuickPhoto(undefined)} />}
    </View>
    {!!quickError && <Text style={styles.error}>{quickError}</Text>}
    <Button title={quickBusy ? "Đang gửi…" : "Gửi ngay"} disabled={quickBusy} onPress={() => void submitQuick(quickPoint, quickPhoto, quickLevel)} />
    <Button secondary title="Để sau" disabled={quickBusy} onPress={() => { setQuickOpen(false); setQuickPoint(null); }} />
  </ScrollView></SafeAreaView>;
  return <SafeAreaView style={styles.page}>
    <View style={styles.header}><View style={styles.headerLeft}><Raindrop size={30} /><View><Text style={styles.headerTitle}>Bản đồ ngập</Text><Text style={styles.headerSub}>Ai cũng xem được</Text></View></View>
      {user ? <Pressable onPress={() => void signOut()}><Text style={styles.headerAction}>Đăng xuất</Text></Pressable>
        : <Pressable style={styles.signInPill} onPress={onSignIn}><Text style={styles.signInPillText}>Đăng nhập</Text></Pressable>}
    </View>
    <MapView ref={map} style={styles.map} initialRegion={initialRegion}
      onRegionChangeComplete={(region) => { mapCenterRef.current = { lat: region.latitude, lng: region.longitude }; }}
      onPanDrag={() => { if (navigating) setFollow(false); }}
      onPress={(event: MapPressEvent) => {
        if (destPicking) {
          const c = event.nativeEvent.coordinate;
          const p: PlacePoint = { lat: c.latitude, lng: c.longitude, label: "Điểm đã chọn trên bản đồ" };
          setDest(p); setDestText(p.label); setDestPicking(false); return;
        }
        if (picking) { setPoint(event.nativeEvent.coordinate); setSelected(null); setPicking(false); }
      }}>
      {reports.data?.map((report) => <Marker key={report.id} coordinate={{ latitude: report.latitude, longitude: report.longitude }} pinColor={report.status === "RESOLVED" ? PIN_RESOLVED : PIN_FLOOD} title={displayAddress(report)} onPress={() => { setSelected(report.id); setPoint(null); setPicking(false); setMyLoc(null); setLocError(""); setSelectedZone(null); }} />)}
      {point && <Marker coordinate={point} pinColor={PIN_PICKED} title="Vị trí đã chọn" />}
      {quickPoint && <Marker coordinate={quickPoint} pinColor={PIN_PICKED} title="Vị trí báo nhanh" />}
      {dest && <Marker coordinate={{ latitude: dest.lat, longitude: dest.lng }} pinColor={PIN_PICKED} title={dest.label} />}
      {routeResults && routeResults[0] && (
        <Polyline
          coordinates={routeResults[0].geometry.map(([latitude, longitude]) => ({ latitude, longitude }))}
          strokeColor="#0B2447"
          strokeWidth={5}
        />
      )}
      {navigating && myPos && (
        <Marker coordinate={{ latitude: myPos.latitude, longitude: myPos.longitude }} anchor={{ x: 0.5, y: 0.5 }} title="Vị trí của tôi">
          <View style={[styles.arrow, myPos.heading !== null && { transform: [{ rotate: `${myPos.heading}deg` }] }]} />
        </Marker>
      )}
      {showZones && zones.data?.map((zone) => (
        <Circle
          key={`zone-${zone.centerLat}-${zone.centerLng}`}
          center={{ latitude: zone.centerLat, longitude: zone.centerLng }}
          radius={zone.radiusM}
          strokeColor="#EA580C"
          fillColor="rgba(234, 88, 12, 0.10)"
          strokeWidth={2}
        />
      ))}
      {/* Vong tron khong bam duoc (react-native-maps Circle khong co
          onPress) nen dat them huy hieu so lan ngap o tam vung — bam
          vao huy hieu thi hien the chi tiet o duoi. */}
      {showZones && zones.data?.map((zone) => (
        <Marker
          key={`zone-badge-${zone.centerLat}-${zone.centerLng}`}
          coordinate={{ latitude: zone.centerLat, longitude: zone.centerLng }}
          anchor={{ x: 0.5, y: 0.5 }}
          onPress={() => { setSelectedZone(zone); setSelected(null); }}
        >
          <View style={styles.zoneBadge}><Text style={styles.zoneBadgeText}>{zone.count}</Text></View>
        </Marker>
      ))}
    </MapView>
    <ScrollView style={styles.bottom} contentContainerStyle={styles.bottomContent}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>Tìm đường tránh ngập</Text>
        <Text style={styles.label}>Điểm đi</Text>
        <TextInput accessibilityLabel="Điểm đi" style={styles.input} value={originText} onChangeText={(t) => { setOriginText(t); setOrigin(null); if (t.trim().length < 3) setOriginSug([]); }} placeholder="Vị trí của tôi" autoCapitalize="none" />
        {originSug.map((s) => (
          <Pressable key={`${s.lat},${s.lng}`} onPress={() => { const p = suggestionToPoint(s); setOrigin(p); setOriginText(p.label); setOriginSug([]); }}>
            <Text style={styles.suggestion}>{s.name}{"\n"}{s.detail}</Text>
          </Pressable>
        ))}
        <Text style={styles.label}>Điểm đến</Text>
        <TextInput accessibilityLabel="Điểm đến" style={styles.input} value={destText} onChangeText={(t) => { setDestText(t); setDest(null); if (t.trim().length < 3) setDestSug([]); }} placeholder="Gõ tên đường, địa điểm…" autoCapitalize="none" />
        {destSug.map((s) => (
          <Pressable key={`${s.lat},${s.lng}`} onPress={() => { const p = suggestionToPoint(s); setDest(p); setDestText(p.label); setDestSug([]); }}>
            <Text style={styles.suggestion}>{s.name}{"\n"}{s.detail}</Text>
          </Pressable>
        ))}
        <View style={styles.row}>
          <Button secondary title="Chọn điểm đến trên bản đồ" onPress={() => setDestPicking(true)} />
        </View>
        {destPicking && <Text style={styles.info}>Chạm vào bản đồ để chọn điểm đến.</Text>}
        {!!routeError && <Text style={styles.error}>{routeError}</Text>}
        {locDenied && <Text style={styles.detail}>Chưa có quyền vị trí: mở Cài đặt → Bản đồ ngập → Vị trí → chọn “Khi dùng ứng dụng”.</Text>}
        <Button title={routeBusy ? "Đang tìm đường…" : "Tìm đường tránh ngập"} onPress={() => void findRoute()} disabled={routeBusy} />
        {routeResults && routeResults[0] && (
          <View style={{ gap: 6 }}>
            <Text style={styles.detail}>{formatDistance(routeResults[0].distanceM)} · {formatDuration(routeResults[0].durationS)}{bestRouteTag(routeResults[0]) ? ` (${bestRouteTag(routeResults[0])})` : ""}</Text>
            {(() => {
              /* Khoang cach tu diem cuoi that cua tuyen den ghim dich
                 (09/12/2026): tuyen xe thuong dung o duong gan nhat, khong
                 dung ngay tai ghim — vd tuyen ket thuc o Le Thai To, ghim
                 Ho Hoan Kiem giua ho con cach 118 m. Hien ngay trong khung
                 tim duong truoc khi dan, khong doi den luc GPS bao da den. */
              const r = routeResults[0];
              const end = r.geometry[r.geometry.length - 1];
              if (!dest || !end) return null;
              const gapM = distanceM(end[0], end[1], dest.lat, dest.lng);
              return gapM >= 10 ? (
                <Text style={styles.detail}>Tuyến kết thúc cách điểm đã chọn khoảng {formatDistance(gapM)} — đi bộ thêm một đoạn ngắn là tới.</Text>
              ) : null;
            })()}
            {routeResults[0].crossed.length > 0
              ? (routeMaxDepthCm(routeResults[0].crossed) >= DEEP_FLOOD_CM
                ? <Text style={styles.error}>Tuyến này vẫn qua nước sâu (sâu nhất {routeMaxDepthCm(routeResults[0].crossed)} cm) — không nên đi qua, cân nhắc đường khác hoặc chờ nước rút.</Text>
                : <Text style={styles.error}>Mọi tuyến đều đi qua điểm ngập — tuyến này đi qua ít nhất ({routeResults[0].crossed.length} điểm).</Text>)
              : <Text style={styles.detail}>Tuyến này tránh được các điểm ngập đang báo.</Text>}
            {!navigating && !!navStatus && <Text style={styles.info}>{navStatus}</Text>}
            {!navigating && <Button title="Bắt đầu chỉ đường" onPress={startNavigation} />}
            {navigating && (
              <View style={{ gap: 6 }}>
                {!!currentInstruction && <Text style={styles.cardTitle}>{currentInstruction}</Text>}
                {!!navStatus && <Text style={styles.info}>{navStatus}</Text>}
                {noViVoice && <Text style={styles.detail}>Máy này chưa có giọng tiếng Việt — chỉ dẫn sẽ đọc bằng giọng mặc định của máy.</Text>}
                <View style={styles.row}>
                  <Button secondary title={muted ? "Bật tiếng" : "Tắt tiếng"} onPress={() => { const next = !muted; setMuted(next); if (next) void stopSpeaking(); }} />
                  {!follow && <Button secondary title="Về vị trí của tôi" onPress={() => { setFollow(true); if (myPos) map.current?.animateToRegion({ latitude: myPos.latitude, longitude: myPos.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 }); }} />}
                </View>
                <Button secondary title="Dừng chỉ đường" onPress={stopNavigation} />
              </View>
            )}
          </View>
        )}
      </View>
      {digest.data && <View style={styles.card}><Text style={styles.cardTitle}>Bản tin ngập hôm nay</Text><Text style={styles.detail}>{digest.data.summary}</Text><Text style={styles.caption}>{digest.data.ai ? "Tóm tắt bằng AI từ báo cáo thật và dự báo mưa · Cập nhật mỗi sáng." : "Tóm tắt từ báo cáo thật và dự báo mưa · Cập nhật mỗi sáng."}</Text></View>}
      {picking && <Text style={styles.info}>Chạm vào bản đồ để chọn vị trí ngập.</Text>}
      {reports.isPending && <ActivityIndicator color={NAVY_BUTTON} />}{reports.error && <Text style={styles.error}>{message(reports.error)}</Text>}
      {!reports.isPending && !reports.error && (reports.data?.length ?? 0) === 0 && !current && !point && <View style={styles.emptyCard}><Raindrop size={56} /><Text style={styles.emptyTitle}>Chưa có điểm ngập nào</Text><Text style={styles.emptyText}>Chạm vào bản đồ để báo điểm ngập mới cho mọi người cùng biết.</Text></View>}
      {current && <View style={styles.card}><Text style={styles.cardTitle}>{displayAddress(current)}</Text><Text style={styles.detail}>{current.status === "RESOLVED" ? "Đã rút nước" : `Mức nước ước lượng: ${current.waterLevelCm} cm`}</Text>{drainEstimateLine(current.estimatedClearInHours) ? <Text style={styles.detail}>{drainEstimateLine(current.estimatedClearInHours)}</Text> : null}<Text style={styles.detail}>{current.description || "Chưa có mô tả."}</Text><Text style={styles.detail}>Đúng {current.confirmCount} · Sai {current.disputeCount}</Text>
        {user ? <View style={styles.row}><Button secondary disabled={vote.isPending || current.myVerdict === "DUNG"} title="Xác nhận đúng" onPress={() => vote.mutate({ report: current, verdict: "DUNG" })} /><Button secondary disabled={vote.isPending || current.myVerdict === "SAI"} title="Báo sai" onPress={() => vote.mutate({ report: current, verdict: "SAI" })} /></View>
          : <Button secondary title="Đăng nhập để xác minh" onPress={onSignIn} />}
        {onsiteCountLines(current).map((line) => <Text key={line} style={styles.detail}>{line}</Text>)}
        {locBusy ? <Text style={styles.detail}>Đang lấy vị trí của bạn…</Text>
          : myLoc && distanceM(myLoc.latitude, myLoc.longitude, current.latitude, current.longitude) <= ONSITE_RADIUS_M ? (
            <View style={styles.row}>
              <Button secondary disabled={onsite.isPending} title="Đúng, đang ngập ở đây" onPress={() => onsite.mutate({ report: current, verdict: "CONFIRM", coords: myLoc })} />
              <Button secondary disabled={onsite.isPending} title="Đã rút rồi" onPress={() => onsite.mutate({ report: current, verdict: "CLEARED", coords: myLoc })} />
            </View>
          ) : myLoc ? (
            <View>
              <Text style={styles.detail}>Đứng gần điểm ngập mới xác nhận được (bạn đang cách khoảng {formatDistanceM(distanceM(myLoc.latitude, myLoc.longitude, current.latitude, current.longitude))}).</Text>
              <Button secondary title="Lấy lại vị trí" onPress={() => void fetchMyLoc()} />
            </View>
          ) : (
            <View>
              <Text style={styles.detail}>{locError || "Đứng gần điểm ngập để xác nhận tại chỗ."}</Text>
              <Button secondary title="Lấy vị trí của tôi để xác nhận" onPress={() => void fetchMyLoc()} />
            </View>
          )}
      </View>}
      {selectedZone && <View style={styles.card}><Text style={styles.cardTitle}>Khu vực từng ngập {selectedZone.count} lần</Text>{zoneLines(selectedZone).map((line) => <Text key={line} style={styles.detail}>{line}</Text>)}<Button secondary title="Đóng" onPress={() => setSelectedZone(null)} /></View>}
      <View style={styles.row}><Button secondary title={showZones ? `✓ Vùng hay ngập (${zones.data?.length ?? 0})` : "Vùng hay ngập"} onPress={() => setShowZones((v) => !v)} /></View>
      <Text style={styles.detail}>Vùng từng ngập nhiều lần, từ báo cáo đã có — không phải ngập lúc này. Bấm vào số trên vòng tròn để xem chi tiết.</Text>
      {point && <Text style={styles.info}>Đã chọn: {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}</Text>}
      <View style={styles.row}><Button secondary title="Chọn trên bản đồ" onPress={() => { setPicking(true); setPoint(null); setSelected(null); }} /><Button secondary title="Vị trí của tôi" onPress={() => void locate()} /></View>
      <Button title="Báo nhanh" onPress={() => void startQuick()} />
      <Button title="Báo điểm ngập" disabled={!point} onPress={() => setForm(true)} /><Button secondary title="Làm mới dữ liệu" onPress={() => void reports.refetch()} />
      <Text style={styles.caption}>{reports.data?.length ?? 0} báo cáo · Chạm vào một điểm để xem chi tiết</Text>
    </ScrollView>
  </SafeAreaView>;
}

export default function Home() {
  const session = authClient.useSession();
  const [signInOpen, setSignInOpen] = useState(false);
  if (session.isPending) return <SafeAreaView style={[styles.page, styles.center]}><ActivityIndicator color={NAVY_BUTTON} /></SafeAreaView>;
  const user = session.data?.user ?? null;
  return (
    <View style={styles.fill}>
      <MapScreen user={user} onSignIn={() => setSignInOpen(true)} />
      {signInOpen && <View style={styles.overlay}><SignIn onDone={() => setSignInOpen(false)} onCancel={() => setSignInOpen(false)} /></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: PAGE }, fill: { flex: 1 }, center: { justifyContent: "center", alignItems: "center" },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: PAGE },
  login: { padding: 24, paddingTop: 60, gap: 14 }, form: { padding: 22, gap: 12 },
  eyebrow: { color: "#0E7490", fontWeight: "800", fontSize: 13, letterSpacing: 1.4 }, title: { color: NAVY, fontWeight: "800", fontSize: 36 }, subtitle: { color: MUTED, fontSize: 17, lineHeight: 25 }, heading: { color: NAVY, fontSize: 26, fontWeight: "800", marginTop: 20 },
  note: { color: "#0E7490", fontSize: 15, lineHeight: 22, backgroundColor: SECONDARY_BG, borderRadius: 12, padding: 12 },
  input: { backgroundColor: "white", borderColor: BORDER, borderWidth: 1, borderRadius: 14, padding: 16, fontSize: 17, color: INK }, multiline: { minHeight: 90, textAlignVertical: "top" }, label: { fontWeight: "700", fontSize: 16, color: INK, marginTop: 6 },
  button: { backgroundColor: NAVY_BUTTON, borderRadius: 14, paddingVertical: 16, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", marginVertical: 4 }, secondary: { backgroundColor: SECONDARY_BG }, disabled: { opacity: 0.45 }, buttonText: { color: "white", fontWeight: "700", fontSize: 17, textAlign: "center" }, secondaryText: { color: NAVY_BUTTON },
  chip: { borderWidth: 1, borderColor: BORDER, backgroundColor: "white", borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16 }, chipSelected: { borderColor: NAVY_BUTTON, backgroundColor: NAVY_BUTTON }, chipText: { color: INK, fontWeight: "700", fontSize: 16 }, chipTextSelected: { color: "white" },
  error: { color: ERROR, marginVertical: 4, fontSize: 15 }, info: { color: "#0E7490", fontWeight: "600", fontSize: 15 }, row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  header: { backgroundColor: NAVY, paddingHorizontal: 18, paddingVertical: 12, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, headerLeft: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 }, headerTitle: { fontSize: 22, color: "white", fontWeight: "800" }, headerSub: { fontSize: 12, color: "#B9D4E4" }, headerAction: { color: CYAN, fontWeight: "700", fontSize: 16 }, signInPill: { backgroundColor: CYAN, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 16 }, signInPillText: { color: NAVY, fontWeight: "800", fontSize: 15 },
  map: { flex: 1, minHeight: 230 }, bottom: { maxHeight: "43%" }, bottomContent: { padding: 16, gap: 6 },
  card: { backgroundColor: "white", borderRadius: 16, padding: 16, gap: 6, borderWidth: 1, borderColor: BORDER }, cardTitle: { fontSize: 19, fontWeight: "800", color: INK }, detail: { color: MUTED, lineHeight: 22, fontSize: 16 }, caption: { color: MUTED, fontSize: 13, textAlign: "center" },
  zoneBadge: { width: 30, height: 30, borderRadius: 15, backgroundColor: "#EA580C", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "white" }, zoneBadgeText: { color: "white", fontWeight: "800", fontSize: 14 },
  emptyCard: { backgroundColor: "white", borderRadius: 16, padding: 20, gap: 6, borderWidth: 1, borderColor: BORDER, alignItems: "center" }, emptyTitle: { fontSize: 19, fontWeight: "800", color: INK }, emptyText: { color: MUTED, fontSize: 16, lineHeight: 22, textAlign: "center" },
  suggestion: { backgroundColor: "white", borderWidth: 1, borderColor: BORDER, borderRadius: 10, padding: 12, marginTop: 6, fontSize: 16, lineHeight: 22, color: INK },
  voiceButton: { backgroundColor: "#08796D" }, voiceRecording: { backgroundColor: "#B3261E" },
  arrow: { width: 0, height: 0, backgroundColor: "transparent", borderStyle: "solid", borderLeftWidth: 12, borderRightWidth: 12, borderBottomWidth: 26, borderLeftColor: "transparent", borderRightColor: "transparent", borderBottomColor: "#0B2447" },
});

