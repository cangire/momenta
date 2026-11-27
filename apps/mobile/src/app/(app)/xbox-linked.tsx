import { Redirect } from "expo-router";

/** Xbox girişinden dönüş adresi; uygulama bu rotaya açılırsa kütüphaneye götür. */
export default function XboxLinked() {
  return <Redirect href="/library" />;
}
