// GET → son Android sürümünün indirme adresi. Davet mesajındaki bağlantı hep aynı kalsın diye
// var; yeni sürüm çıkınca yalnızca aşağıdaki adres değişir (README → Yeni sürüm).
const APK = "https://expo.dev/artifacts/eas/d5G9XjO4iodvKH8G4jw0Wi4jQbJqIwo4H7_nMe6js3o.apk";

Deno.serve(() =>
  new Response(null, { status: 302, headers: { Location: APK, "Cache-Control": "no-store" } })
);
