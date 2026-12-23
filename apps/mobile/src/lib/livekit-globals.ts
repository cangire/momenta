/** LiveKit'in telefondaki WebRTC küreselleri. Web'de gerekmez (livekit-globals.web.ts). */
export async function registerLivekit() {
  const { registerGlobals } = await import("@livekit/react-native");
  registerGlobals();
}
