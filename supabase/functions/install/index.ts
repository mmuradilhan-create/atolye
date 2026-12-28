// GET → son Android sürümünün indirme adresi. Davet mesajındaki bağlantı hep aynı kalsın diye
// var; yeni sürüm çıkınca yalnızca aşağıdaki adres değişir (README → Yeni sürüm).
const APK = "https://expo.dev/artifacts/eas/Wr1v1tmn2j_Hq-xTvQTSKsJU1h5rURe1ctlNkY8HOLw.apk";

Deno.serve(() =>
  new Response(null, { status: 302, headers: { Location: APK, "Cache-Control": "no-store" } })
);
