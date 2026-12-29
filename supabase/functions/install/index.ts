// GET → son Android sürümünün indirme adresi. Davet mesajındaki bağlantı hep aynı kalsın diye
// var; yeni sürüm çıkınca yalnızca aşağıdaki adres değişir (README → Yeni sürüm).
const APK = "https://expo.dev/artifacts/eas/mrGfU-C6ld04lC8oVdFwc0vSLv1rD0bQWR6QKOdP_kw.apk";

Deno.serve(() =>
  new Response(null, { status: 302, headers: { Location: APK, "Cache-Control": "no-store" } })
);
