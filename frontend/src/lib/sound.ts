// Âm thanh tổng hợp bằng Web Audio API (không cần file âm thanh).
// Kiểu BOM TẤN: trầm, to, có lực — rumble dâng + braam, whoosh sâu, boom điện ảnh.
// QUAN TRỌNG: loa laptop (MacBook Air) hầu như không phát được tần số dưới
// ~100Hz, nên mọi tiếng trầm đều phải có thêm một lớp sóng hài ở tần số cao
// hơn (100-300Hz) để tai vẫn nghe rõ lực nổ trên loa nhỏ. Tiếng boom dùng
// sóng sine trầm + một sóng triangle gấp đôi tần số làm "thân" tiếng nổ.
// Gọi ensureAudio() trong một cử chỉ người dùng (pointerdown) để trình
// duyệt cho phép phát; sau đó các hàm play* phát được bất cứ lúc nào.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;

const MUTE_KEY = "auth-sound-muted";

export function ensureAudio() {
  if (typeof window === "undefined") return;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
}

export function isSoundMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSoundMuted(m: boolean) {
  try {
    window.localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* bỏ qua nếu không ghi được */
  }
}

function noiseBuffer(c: AudioContext, seconds: number): AudioBuffer {
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * seconds), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Tiếng hút năng lượng (0.7s): rumble trầm dâng lên + braam + vệt cao vút —
   như động cơ khổng lồ đang gầm lên trước khi bắn. */
export function playCharge() {
  if (isSoundMuted()) return;
  ensureAudio();
  if (!ctx || !master) return;
  const t0 = ctx.currentTime;
  // Rumble: răng cưa 90 -> 160Hz (nghe rõ trên loa laptop) qua lowpass.
  const rumble = ctx.createOscillator();
  rumble.type = "sawtooth";
  rumble.frequency.setValueAtTime(90, t0);
  rumble.frequency.exponentialRampToValueAtTime(160, t0 + 0.65);
  const lpR = ctx.createBiquadFilter();
  lpR.type = "lowpass";
  lpR.frequency.setValueAtTime(300, t0);
  lpR.frequency.exponentialRampToValueAtTime(900, t0 + 0.65);
  const gR = ctx.createGain();
  gR.gain.setValueAtTime(0.0001, t0);
  gR.gain.exponentialRampToValueAtTime(0.3, t0 + 0.6);
  gR.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
  rumble.connect(lpR);
  lpR.connect(gR);
  gR.connect(master);
  rumble.start(t0);
  rumble.stop(t0 + 0.72);
  // Braam: sine 110 -> 180Hz, lớp trầm nghe rõ.
  const braam = ctx.createOscillator();
  braam.type = "sine";
  braam.frequency.setValueAtTime(110, t0);
  braam.frequency.exponentialRampToValueAtTime(180, t0 + 0.65);
  const gB = ctx.createGain();
  gB.gain.setValueAtTime(0.0001, t0);
  gB.gain.exponentialRampToValueAtTime(0.25, t0 + 0.6);
  gB.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
  braam.connect(gB);
  gB.connect(master);
  braam.start(t0);
  braam.stop(t0 + 0.72);
  // Spool: nhiễu dâng lên, tạo cảm giác năng lượng đang cuộn vào.
  const spool = ctx.createBufferSource();
  spool.buffer = noiseBuffer(ctx, 0.7);
  const lpS = ctx.createBiquadFilter();
  lpS.type = "lowpass";
  lpS.frequency.setValueAtTime(300, t0);
  lpS.frequency.exponentialRampToValueAtTime(2000, t0 + 0.65);
  const gS = ctx.createGain();
  gS.gain.setValueAtTime(0.0001, t0);
  gS.gain.exponentialRampToValueAtTime(0.2, t0 + 0.6);
  gS.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
  spool.connect(lpS);
  lpS.connect(gS);
  gS.connect(master);
  spool.start(t0);
  spool.stop(t0 + 0.72);
  // Sheen: vệt cao vút 600 -> 1200Hz, rất nhỏ, để tai nghe rõ tiếng đang dâng.
  const sheen = ctx.createOscillator();
  sheen.type = "sine";
  sheen.frequency.setValueAtTime(600, t0);
  sheen.frequency.exponentialRampToValueAtTime(1200, t0 + 0.65);
  const gSh = ctx.createGain();
  gSh.gain.setValueAtTime(0.0001, t0);
  gSh.gain.exponentialRampToValueAtTime(0.06, t0 + 0.6);
  gSh.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.7);
  sheen.connect(gSh);
  gSh.connect(master);
  sheen.start(t0);
  sheen.stop(t0 + 0.72);
}

/** Tiếng phóng (0.45s): whoosh sâu + đấm sub-bass — như tên lửa bắn ra. */
export function playLaunch() {
  if (isSoundMuted()) return;
  ensureAudio();
  if (!ctx || !master) return;
  const t0 = ctx.currentTime;
  const whoosh = ctx.createBufferSource();
  whoosh.buffer = noiseBuffer(ctx, 0.5);
  const lpW = ctx.createBiquadFilter();
  lpW.type = "lowpass";
  lpW.frequency.setValueAtTime(3000, t0);
  lpW.frequency.exponentialRampToValueAtTime(200, t0 + 0.4);
  const gW = ctx.createGain();
  gW.gain.setValueAtTime(0.0001, t0);
  gW.gain.exponentialRampToValueAtTime(0.45, t0 + 0.05);
  gW.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
  whoosh.connect(lpW);
  lpW.connect(gW);
  gW.connect(master);
  whoosh.start(t0);
  whoosh.stop(t0 + 0.47);
  // Thump: triangle 160 -> 70Hz (triangle có sóng hài lẻ nên nghe rõ hơn sine).
  const thump = ctx.createOscillator();
  thump.type = "triangle";
  thump.frequency.setValueAtTime(160, t0);
  thump.frequency.exponentialRampToValueAtTime(70, t0 + 0.3);
  const gT = ctx.createGain();
  gT.gain.setValueAtTime(0.5, t0);
  gT.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35);
  thump.connect(gT);
  gT.connect(master);
  thump.start(t0);
  thump.stop(t0 + 0.37);
  const crack = ctx.createBufferSource();
  crack.buffer = noiseBuffer(ctx, 0.1);
  const hpC = ctx.createBiquadFilter();
  hpC.type = "highpass";
  hpC.frequency.value = 1200;
  const gC = ctx.createGain();
  gC.gain.setValueAtTime(0.3, t0);
  gC.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
  crack.connect(hpC);
  hpC.connect(gC);
  gC.connect(master);
  crack.start(t0);
  crack.stop(t0 + 0.1);
}

/** Tiếng va chạm (0.8s): BOOM điện ảnh — sub-bass vang dài + braam
   đồng thau + nổ trầm + crack mở đầu. To và nặng nhất trong 3 tiếng.
   Boom có thêm lớp "thân" triangle gấp đôi tần số để loa laptop vẫn
   nghe rõ lực nổ, không chỉ rung sub-bass. */
export function playImpact() {
  if (isSoundMuted()) return;
  ensureAudio();
  if (!ctx || !master) return;
  const t0 = ctx.currentTime;
  const crack = ctx.createBufferSource();
  crack.buffer = noiseBuffer(ctx, 0.1);
  const hpC = ctx.createBiquadFilter();
  hpC.type = "highpass";
  hpC.frequency.value = 1500;
  const gC = ctx.createGain();
  gC.gain.setValueAtTime(0.4, t0);
  gC.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.08);
  crack.connect(hpC);
  hpC.connect(gC);
  gC.connect(master);
  crack.start(t0);
  crack.stop(t0 + 0.1);
  // Boom trầm: sine 130 -> 55Hz, vang dài 0.8s.
  const boom = ctx.createOscillator();
  boom.type = "sine";
  boom.frequency.setValueAtTime(130, t0);
  boom.frequency.exponentialRampToValueAtTime(55, t0 + 0.7);
  const gB = ctx.createGain();
  gB.gain.setValueAtTime(0.65, t0);
  gB.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
  boom.connect(gB);
  gB.connect(master);
  boom.start(t0);
  boom.stop(t0 + 0.82);
  // Thân tiếng nổ: triangle 260 -> 110Hz (gấp đôi boom), để loa nhỏ vẫn nghe rõ.
  const body = ctx.createOscillator();
  body.type = "triangle";
  body.frequency.setValueAtTime(260, t0);
  body.frequency.exponentialRampToValueAtTime(110, t0 + 0.6);
  const gBody = ctx.createGain();
  gBody.gain.setValueAtTime(0.35, t0);
  gBody.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.65);
  body.connect(gBody);
  gBody.connect(master);
  body.start(t0);
  body.stop(t0 + 0.67);
  const braam = ctx.createOscillator();
  braam.type = "sawtooth";
  braam.frequency.setValueAtTime(110, t0);
  braam.frequency.exponentialRampToValueAtTime(90, t0 + 0.5);
  const lpBr = ctx.createBiquadFilter();
  lpBr.type = "lowpass";
  lpBr.frequency.value = 500;
  const gBr = ctx.createGain();
  gBr.gain.setValueAtTime(0.3, t0);
  gBr.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
  braam.connect(lpBr);
  lpBr.connect(gBr);
  gBr.connect(master);
  braam.start(t0);
  braam.stop(t0 + 0.62);
  const explosion = ctx.createBufferSource();
  explosion.buffer = noiseBuffer(ctx, 0.6);
  const lpE = ctx.createBiquadFilter();
  lpE.type = "lowpass";
  lpE.frequency.setValueAtTime(1200, t0);
  lpE.frequency.exponentialRampToValueAtTime(150, t0 + 0.5);
  const gE = ctx.createGain();
  gE.gain.setValueAtTime(0.45, t0);
  gE.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.55);
  explosion.connect(lpE);
  lpE.connect(gE);
  gE.connect(master);
  explosion.start(t0);
  explosion.stop(t0 + 0.57);
}
