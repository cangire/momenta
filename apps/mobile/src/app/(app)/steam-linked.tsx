import { Redirect } from "expo-router";

/**
 * Steam girişinden dönüş adresi. Normalde tarayıcı oturumu bu adresi yakalar;
 * Android'de uygulama bu rotaya açılırsa kullanıcıyı kütüphaneye götür.
 */
export default function SteamLinked() {
  return <Redirect href="/library" />;
}
